import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, expect, it, vi } from "vitest";
import { DropdownMenuItem } from "@/components/ui/dropdown-menu";
import { SplitButton } from "./split-button";

const hosts: { unmount: () => Promise<void> }[] = [];
async function mount(node: React.ReactNode) {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  const host = document.body.appendChild(document.createElement("div"));
  const root = createRoot(host);
  await act(async () => root.render(node));
  hosts.push({
    unmount: async () => {
      await act(async () => root.unmount());
      host.remove();
    },
  });
  return host;
}
afterEach(async () => {
  for (const host of hosts.splice(0)) await host.unmount();
  vi.unstubAllGlobals();
});

// H55
it("runs the usual action from the button and keeps the variations behind the named arrow", async () => {
  const usual = vi.fn();
  const other = vi.fn();
  const host = await mount(
    <SplitButton
      onClick={usual}
      menuLabel="Other exports"
      menu={<DropdownMenuItem onSelect={other}>Attendance</DropdownMenuItem>}
    >
      Export
    </SplitButton>,
  );
  const [main, arrow] = host.querySelectorAll("button");
  await act(async () => main?.click());
  expect(usual).toHaveBeenCalledOnce();
  expect(document.querySelector("[role=menu]")).toBeNull();
  expect(arrow?.getAttribute("aria-label")).toBe("Other exports");
  await act(async () =>
    arrow?.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true })),
  );
  await act(async () => document.querySelector<HTMLElement>("[role=menuitem]")?.click());
  expect(other).toHaveBeenCalledOnce();
  expect(usual).toHaveBeenCalledOnce();
});

it("locks both halves while the action runs", async () => {
  const host = await mount(
    <SplitButton loading menuLabel="Other exports" menu={<DropdownMenuItem>A</DropdownMenuItem>}>
      Export
    </SplitButton>,
  );
  expect(
    [...host.querySelectorAll("button")].map(
      (button) => button.disabled || button.getAttribute("aria-disabled") === "true",
    ),
  ).toEqual([true, true]);
});

it("is a plain button when there is nothing behind the arrow", async () => {
  const host = await mount(
    <SplitButton menuLabel="Other exports" menu={false}>
      Export
    </SplitButton>,
  );
  expect(host.querySelectorAll("button")).toHaveLength(1);
});
