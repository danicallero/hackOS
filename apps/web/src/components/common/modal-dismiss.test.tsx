import { UsersIcon } from "@phosphor-icons/react/dist/csr/Users";
import userEvent from "@testing-library/user-event";
import { act, useState } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { Modal } from "./modal";
import { SidePanelEditor } from "./side-panel-editor";

vi.mock("@/lib/i18n", () => ({ useLocale: () => ({ t: (key: string) => key }) }));

(globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT =
  true;

interface Guard {
  pending?: boolean;
  dirty?: boolean;
}

function Harness({ as: Overlay, ...guard }: { as: typeof Modal | typeof SidePanelEditor } & Guard) {
  const [open, setOpen] = useState(true);
  return (
    <Overlay icon={UsersIcon} title="Rename" open={open} onOpenChange={setOpen} {...guard}>
      <input aria-label="Name" />
      <input aria-label="Search" type="search" />
    </Overlay>
  );
}

describe.each([
  ["Modal", Modal],
  ["SidePanelEditor", SidePanelEditor],
] as const)("closing a %s", (_, Overlay) => {
  let container: HTMLDivElement;
  let root: Root;
  const user = userEvent.setup({ pointerEventsCheck: 0 });
  const isOpen = () => document.querySelector('[role="dialog"]') !== null;
  const show = async (guard: Guard = {}) => {
    await act(async () => root.render(<Harness as={Overlay} {...guard} />));
    // The outside-click listener is attached on the next task.
    await act(async () => new Promise((resolve) => setTimeout(resolve, 0)));
  };
  const clickOutside = () =>
    act(async () => {
      const scrim = document.querySelector('[data-slot$="-overlay"]') as HTMLElement;
      await user.click(scrim);
    });
  const field = (name: string) =>
    document.querySelector(`[aria-label="${name}"]`) as HTMLInputElement;

  beforeEach(() => {
    container = document.createElement("div");
    document.body.append(container);
    root = createRoot(container);
  });
  afterEach(async () => {
    await act(async () => root.unmount());
    container.remove();
  });

  it("closes on a click outside while nothing was typed", async () => {
    await show();
    await clickOutside();
    expect(isOpen()).toBe(false);
  });

  it("keeps typed text on a click outside, and still closes with Escape", async () => {
    await show();
    await act(async () => user.type(field("Name"), "North"));
    await clickOutside();
    expect(isOpen()).toBe(true);
    await act(async () => user.keyboard("{Escape}"));
    expect(isOpen()).toBe(false);
  });

  it("does not take a search for unsaved text", async () => {
    await show();
    await act(async () => user.type(field("Search"), "North"));
    await clickOutside();
    expect(isOpen()).toBe(false);
  });

  it("lets the caller say whether there are changes", async () => {
    await show({ dirty: true });
    await clickOutside();
    expect(isOpen()).toBe(true);
    await show({ dirty: false });
    await act(async () => user.type(field("Name"), "North"));
    await clickOutside();
    expect(isOpen()).toBe(false);
  });

  it("closes with nothing while it saves", async () => {
    await show({ pending: true });
    await clickOutside();
    await act(async () => user.keyboard("{Escape}"));
    const close = document.querySelector<HTMLButtonElement>('[data-slot$="-close"]');
    expect(close?.disabled).toBe(true);
    expect(isOpen()).toBe(true);
    await show();
    await act(async () => user.keyboard("{Escape}"));
    expect(isOpen()).toBe(false);
  });
});
