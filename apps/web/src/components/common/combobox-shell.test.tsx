import { getByRole, queryByRole } from "@testing-library/dom";
import { act, useState } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { CommandGroup } from "@/components/ui/command";
import { ComboboxItem, ComboboxShell, type ComboboxShellProps } from "./combobox-shell";

vi.mock("@/lib/i18n", () => ({ useLocale: () => ({ t: (key: string) => key }) }));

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
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
});
afterEach(() => {
  act(() => root.unmount());
  host.remove();
});

function Harness(props: Partial<ComboboxShellProps> & { onPick?: () => void }) {
  const [open, setOpen] = useState(false);
  const { onPick, ...rest } = props;
  return (
    <ComboboxShell
      open={open}
      onOpenChange={setOpen}
      label={null}
      placeholder="Pick one"
      searchPlaceholder="Search"
      {...rest}
    >
      <CommandGroup>
        <ComboboxItem selected value="a" onSelect={() => onPick?.()}>
          Alpha
        </ComboboxItem>
      </CommandGroup>
    </ComboboxShell>
  );
}

async function render(props: Parameters<typeof Harness>[0] = {}) {
  await act(async () => root.render(<Harness {...props} />));
}

const trigger = () => getByRole(host, "combobox");
const content = () => document.body.querySelector<HTMLElement>('[role="dialog"]');

it("shows the placeholder, then the label once one is selected", async () => {
  await render();
  expect(trigger().textContent).toBe("Pick one");
  await render({ label: "Alpha" });
  expect(trigger().textContent).toBe("Alpha");
});

it("opens from the arrow keys and selects through the item", async () => {
  const onPick = vi.fn();
  await render({ onPick });
  await act(async () => {
    trigger().dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowDown", bubbles: true }));
  });
  expect(trigger().getAttribute("aria-expanded")).toBe("true");
  expect(content()?.className).toContain("outline-hidden");
  const option = document.body.querySelector<HTMLElement>('[role="option"]');
  await act(async () => option?.click());
  expect(onPick).toHaveBeenCalledOnce();
});

it("reports blur once when the list closes", async () => {
  const onBlur = vi.fn();
  await render({ onBlur });
  await act(async () => trigger().click());
  await act(async () => trigger().click());
  expect(onBlur).toHaveBeenCalledTimes(1);
});

it("shows loading, then an alert with retry in place of the empty row", async () => {
  const onRetry = vi.fn();
  await render({ loading: true, empty: "Nothing" });
  await act(async () => trigger().click());
  expect(getByRole(document.body, "status").textContent).toBe("searchingEllipsis");
  await act(async () => root.render(<Harness error="Broke" onRetry={onRetry} empty="Nothing" />));
  await act(async () => trigger().click());
  await act(async () => trigger().click());
  const alert = getByRole(document.body, "alert");
  expect(alert.textContent).toContain("Broke");
  expect(queryByRole(document.body, "status")).toBeNull();
  await act(async () => getByRole(alert, "button").click());
  expect(onRetry).toHaveBeenCalledOnce();
});
