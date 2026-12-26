import userEvent from "@testing-library/user-event";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { api } from "@/lib/api";
import { resetServerStateForTests } from "@/lib/server-state";
import { DirectoryPicker } from "./directory-picker";
import { EntityCombobox } from "./entity-combobox";
import { TimezonePicker } from "./timezone-picker";
import { type UserOption, UserPicker } from "./user-picker";

vi.mock("@/lib/i18n", () => ({ useLocale: () => ({ t: (key: string) => key }) }));
vi.mock("@/lib/session", () => ({ useSessionContext: () => ({ status: "unauthenticated" }) }));

(globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT =
  true;

let host: HTMLDivElement;
let root: Root;
beforeEach(() => {
  globalThis.ResizeObserver ??= class {
    observe() {}
    unobserve() {}
    disconnect() {}
  } as unknown as typeof ResizeObserver;
  Element.prototype.scrollIntoView ??= () => {};
  resetServerStateForTests();
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
});
afterEach(() => {
  act(() => root.unmount());
  host.remove();
  vi.restoreAllMocks();
});

const render = (node: React.ReactNode) => act(async () => root.render(node));
const press = (keys: string) => act(async () => userEvent.keyboard(keys));
const settle = (assertion: () => void) => vi.waitFor(assertion, { timeout: 10_000 });
const highlighted = () =>
  document.body.querySelector('[role="option"][aria-selected="true"]')?.textContent;

async function open() {
  host.querySelector<HTMLElement>('[role="combobox"]')?.focus();
  await press("{ArrowDown}");
}

// H72, H55
it("EntityCombobox keeps its value on Enter right after opening", async () => {
  const onChange = vi.fn();
  await render(
    <EntityCombobox
      options={[
        { id: 1, name: "Uno" },
        { id: 2, name: "Dos" },
      ]}
      value="2"
      onChange={onChange}
      getId={(option) => option.id}
      getLabel={(option) => option.name}
      noneLabel="None"
    />,
  );
  await open();
  expect(highlighted()).toBe("Dos");
  await press("{Enter}");
  expect(onChange).toHaveBeenCalledExactlyOnceWith("2");
});

it("TimezonePicker lists and opens on a zone past its first page", async () => {
  await render(<TimezonePicker value="Europe/Madrid" onChange={vi.fn()} />);
  await open();
  expect(highlighted()).toContain("Europe/Madrid");
});

it("UserPicker opens on the chosen account when the first page lacks it", async () => {
  const person = (id: number, name: string): UserOption => ({
    id,
    name,
    surname: null,
    email: `${name}@example.test`,
  });
  const search = async (query: string) =>
    query ? [person(9, "zoe")] : [person(1, "ana"), person(2, "bea")];
  const onChange = vi.fn();
  await render(<UserPicker value="" onChange={onChange} search={search} />);
  await open();
  await settle(() => expect(highlighted()).toContain("ana"));
  await press("zoe");
  await settle(() => expect(highlighted()).toContain("zoe"));
  await press("{Enter}");
  expect(onChange).toHaveBeenCalledWith("9", expect.objectContaining({ id: 9 }));
  await render(<UserPicker value="9" onChange={onChange} search={search} />);
  await open();
  await settle(() => expect(document.body.textContent).toContain("ana"));
  expect(highlighted()).toContain("zoe");
});

it("DirectoryPicker opens on the stored entry when the first page lacks it", async () => {
  vi.spyOn(api, "get").mockImplementation(async (_path, options) => ({
    degrees: (options?.query as { ids?: string })?.ids
      ? [{ id: 70, name: "Zooloxía" }]
      : [{ id: 1, name: "Arte" }],
  }));
  await render(<DirectoryPicker directory="degrees" value="70" onChange={vi.fn()} />);
  await open();
  await settle(() => expect(document.body.textContent).toContain("Arte"));
  expect(highlighted()).toBe("Zooloxía");
});
