import userEvent from "@testing-library/user-event";
import { act, useState } from "react";
import { beforeEach, expect, it, vi } from "vitest";
import { setupReactRoot } from "@/test/react-root";
import { PositionEditor } from "./position-editor";

vi.mock("@/lib/i18n", () => ({ useLocale: () => ({ language: "en", t: (key: string) => key }) }));

vi.stubGlobal(
  "ResizeObserver",
  class {
    observe() {}
    unobserve() {}
    disconnect() {}
  },
);

const dom = setupReactRoot();
const moved = vi.fn<(position: number) => Promise<void>>();

function Row() {
  const [busy, setBusy] = useState(false);
  return (
    <PositionEditor
      team="Rover"
      position={2}
      minPosition={2}
      movable
      busy={busy}
      onMove={async (position) => {
        setBusy(true);
        await moved(position);
        setBusy(false);
      }}
    />
  );
}

const user = userEvent.setup();
const press = (keys: string) => act(async () => user.keyboard(keys));
const button = () => dom.container.querySelector("button");
const field = () => dom.container.querySelector("input")!;

beforeEach(async () => {
  moved.mockReset().mockResolvedValue();
  await act(async () => dom.root.render(<Row />));
  await act(async () => user.click(button()!));
  await act(async () => user.clear(field()));
});

it("explains an impossible position and returns the focus on Escape (H30)", async () => {
  await press("1{Enter}");
  expect(moved).not.toHaveBeenCalled();
  expect(field().getAttribute("aria-invalid")).toBe("true");
  expect(document.querySelector("[role=alert]")?.textContent).toBe("queuePositionFrom");
  await press("{Escape}");
  expect(document.activeElement).toBe(button());
  expect(button()?.textContent).toBe("editScheduleFieldAria: #2");
});

it("does not move on leaving the field; Enter moves, then returns the focus to the button (H30)", async () => {
  await press("4");
  await act(async () => user.click(document.body));
  expect(moved).not.toHaveBeenCalled();
  expect(field().value).toBe("4");
  await act(async () => user.click(field()));
  await press("{Enter}");
  expect(moved).toHaveBeenCalledExactlyOnceWith(4);
  await vi.waitFor(() => expect(document.activeElement).toBe(button()));
});

it("saves and cancels with the buttons a number keypad has no key for (H30)", async () => {
  const press = (label: string) =>
    act(async () => user.click(dom.container.querySelector(`button[aria-label="${label}"]`)!));
  await act(async () => user.keyboard("4"));
  await press("cancelEditing");
  expect(moved).not.toHaveBeenCalled();
  expect(button()?.textContent).toBe("editScheduleFieldAria: #2");
  await act(async () => user.click(button()!));
  await act(async () => user.clear(field()));
  await act(async () => user.keyboard("5"));
  await press("saveChanges");
  expect(moved).toHaveBeenCalledExactlyOnceWith(5);
});
