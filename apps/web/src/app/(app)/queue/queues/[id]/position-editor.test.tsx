import userEvent from "@testing-library/user-event";
import { act, useState } from "react";
import { beforeEach, expect, it, vi } from "vitest";
import { setupReactRoot } from "@/test/react-root";
import { PositionEditor } from "./position-editor";

vi.mock("@/lib/i18n", () => ({ useLocale: () => ({ language: "en", t: (key: string) => key }) }));

const dom = setupReactRoot();
const moved = vi.fn<(position: number) => Promise<void>>();

function Row() {
  const [busy, setBusy] = useState(false);
  return (
    <PositionEditor
      team="Rover"
      position={2}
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
  await press("0{Enter}");
  expect(moved).not.toHaveBeenCalled();
  expect(field().getAttribute("aria-invalid")).toBe("true");
  expect(dom.container.querySelector("[role=alert]")?.textContent).toBe("wholeNumberRequired");
  await press("{Escape}");
  expect(document.activeElement).toBe(button());
  expect(button()?.getAttribute("aria-label")).toBe("editScheduleFieldAria: #2");
});

it("moves only on Enter, then returns the focus to the button (H30)", async () => {
  await press("4");
  await act(async () => user.click(document.body));
  expect(moved).not.toHaveBeenCalled();
  expect(field().value).toBe("4");
  await act(async () => user.click(field()));
  await press("{Enter}");
  expect(moved).toHaveBeenCalledExactlyOnceWith(4);
  await vi.waitFor(() => expect(document.activeElement).toBe(button()));
});
