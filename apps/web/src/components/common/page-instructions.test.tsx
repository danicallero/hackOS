import userEvent from "@testing-library/user-event";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { PageInstructions } from "./page-instructions";

vi.mock("@/lib/i18n", () => ({ useLocale: () => ({ t: (key: string) => key, language: "en" }) }));
vi.mock("@/lib/session", () => ({ useMe: () => ({ id: 5 }) }));

(globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT =
  true;

const body = { en: "Bring items", es: "", gl: "" };
let root: Root;
let node: HTMLDivElement;
beforeEach(() => {
  const stored = new Map<string, string>();
  vi.stubGlobal("localStorage", {
    getItem: (key: string) => stored.get(key) ?? null,
    setItem: (key: string, value: string) => stored.set(key, value),
  });
  node = document.createElement("div");
  document.body.append(node);
  root = createRoot(node);
});
afterEach(() => {
  act(() => root.unmount());
  node.remove();
  vi.unstubAllGlobals();
});

const render = (element: React.ReactNode) => act(async () => root.render(element));
const trigger = () => node.querySelector('[data-slot="accordion-trigger"]')!;

describe("planning page instructions (H71)", () => {
  it("opens the first time and remembers that the account collapsed them", async () => {
    await render(<PageInstructions page="merch" body={body} />);
    expect(node.textContent).toContain("Bring items");
    await act(async () => userEvent.setup().click(trigger()));
    act(() => root.unmount());
    root = createRoot(node);
    await render(<PageInstructions page="merch" body={body} />);
    expect(trigger().getAttribute("aria-expanded")).toBe("false");
  });

  it("opens from a toolbar button", async () => {
    await render(<PageInstructions page="merch" body={body} variant="button" />);
    expect(node.textContent).toBe("");
    await act(async () =>
      userEvent.setup().click(node.querySelector('[aria-label="sponsorPageInstructions"]')!),
    );
    expect(document.querySelector('[role="dialog"]')?.textContent).toContain("Bring items");
  });

  it("renders nothing when unwritten", async () => {
    await render(<PageInstructions page="merch" body={{ en: "", es: "", gl: "" }} />);
    expect(node.innerHTML).toBe("");
  });
});
