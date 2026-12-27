import { act, type ReactNode } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

(globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT =
  true;

vi.mock("@/lib/api", () => ({ api: { get: vi.fn() } }));

import { api } from "@/lib/api";
import {
  resetServerStateForTests,
  setServerStateIdentity,
  setServerStateLanguage,
} from "@/lib/server-state";
import { setupReactRoot } from "@/test/react-root";
import { useFoodIntolerances } from "./use-food-intolerances";
import { useServerResource } from "./use-server-resource";
import { useShirtSizes } from "./use-shirt-sizes";

describe("dictionary hooks on server-state (#1003)", () => {
  let container: HTMLDivElement;
  let root: Root;
  let intol: ReturnType<typeof useFoodIntolerances>;
  let shirts: ReturnType<typeof useShirtSizes>;

  function Probe() {
    intol = useFoodIntolerances();
    shirts = useShirtSizes();
    return null;
  }
  const render = () => act(async () => root.render(<Probe />));

  beforeEach(() => {
    resetServerStateForTests();
    setServerStateIdentity(1);
    container = document.createElement("div");
    root = createRoot(container);
  });
  afterEach(() => {
    act(() => root.unmount());
    vi.mocked(api.get).mockReset();
  });

  it("shares one request per resource", async () => {
    vi.mocked(api.get).mockImplementation(async (path: string) =>
      path.includes("intolerances") ? { intolerances: [{ id: 1 }] } : { shirtSizes: ["S", "M"] },
    );
    await render();
    await render();
    expect(api.get).toHaveBeenCalledTimes(2);
    expect(shirts.sizes).toEqual(["S", "M"]);
    expect(intol.intolerances).toEqual([{ id: 1 }]);
  });

  it("surfaces failures instead of an empty or fabricated list", async () => {
    vi.mocked(api.get).mockRejectedValue(new Error("down"));
    await render();
    expect(intol.error).toBeInstanceOf(Error);
    expect(intol.intolerances).toEqual([]);
    expect(shirts.error).toBeInstanceOf(Error);
    expect(shirts.sizes).toEqual([]);

    vi.mocked(api.get).mockImplementation(async () => ({ shirtSizes: ["L"], intolerances: [] }));
    await act(async () => shirts.reload());
    expect(shirts.sizes).toEqual(["L"]);
    expect(shirts.error).toBeNull();
  });

  it("drops cached data and re-reads when the identity changes", async () => {
    vi.mocked(api.get).mockImplementation(async () => ({ shirtSizes: ["S"], intolerances: [] }));
    await render();
    expect(api.get).toHaveBeenCalledTimes(2);
    vi.mocked(api.get).mockImplementation(async () => ({ shirtSizes: ["XL"], intolerances: [] }));
    await act(async () => setServerStateIdentity(2));
    expect(api.get).toHaveBeenCalledTimes(4);
    expect(shirts.sizes).toEqual(["XL"]);
  });
});

it("reads again what the API names in the account's language, with the old names on screen (H50)", async () => {
  resetServerStateForTests();
  setServerStateIdentity(1);
  setServerStateLanguage("es");
  const root = createRoot(document.createElement("div"));
  let named: string | null = null;
  const readNamed = vi.fn(async () => "Taller");
  const readPlain = vi.fn(async () => "M");
  function Probe() {
    named = useServerResource(["named"], readNamed, { namedByAccount: true }).data;
    useServerResource(["plain"], readPlain);
    return null;
  }
  await act(async () => root.render(<Probe />));
  await act(async () => setServerStateLanguage("es"));
  expect(readNamed).toHaveBeenCalledTimes(1);

  let answer: (name: string) => void = () => undefined;
  readNamed.mockImplementation(() => new Promise((resolve) => (answer = resolve)));
  await act(async () => setServerStateLanguage("en"));
  expect(named).toBe("Taller");
  await act(async () => answer("Workshop"));
  expect(named).toBe("Workshop");
  expect(readPlain).toHaveBeenCalledTimes(1);
  act(() => root.unmount());
});

describe("an action that ends after its view changed (#2120)", () => {
  const dom = setupReactRoot();
  let view: ReturnType<typeof useServerResource<string>>;
  const stored: Record<number, string> = {};
  const read = vi.fn(async (id: number) => stored[id]);

  function Person({ id }: { id: number }) {
    view = useServerResource(["late-person", id], () => read(id));
    return null;
  }
  const show = (node: ReactNode) => act(async () => dom.root.render(node));

  beforeEach(() => {
    resetServerStateForTests();
    read.mockClear();
    Object.assign(stored, { 1: "Ada", 2: "Grace" });
  });

  it("stores its result under its own key", async () => {
    await show(<Person id={1} />);
    const { mutate } = view;
    await show(<Person id={2} />);
    await act(async () => mutate("Ada Lovelace"));
    expect(view.data).toBe("Grace");
    await show(<Person id={1} />);
    expect(view.data).toBe("Ada Lovelace");
  });

  it("reloads its own key, not the one on screen", async () => {
    await show(<Person id={1} />);
    const { reload } = view;
    await show(<Person id={2} />);
    stored[1] = "Ada Lovelace";
    await act(async () => reload());
    expect(view.data).toBe("Grace");
    expect(read).toHaveBeenCalledTimes(2);
    await show(<Person id={1} />);
    expect(view.data).toBe("Ada Lovelace");
  });

  it("updates the view opened since then, with one read", async () => {
    await show(<Person key="old" id={1} />);
    const { reload } = view;
    await show(<Person key="new" id={1} />);
    read.mockClear();
    stored[1] = "Ada Lovelace";
    await act(async () => reload());
    expect(view.data).toBe("Ada Lovelace");
    expect(read).toHaveBeenCalledOnce();
  });
});
