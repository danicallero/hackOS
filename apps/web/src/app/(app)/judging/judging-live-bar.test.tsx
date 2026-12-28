import { getByRole } from "@testing-library/dom";
import userEvent from "@testing-library/user-event";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { hintOf } from "@/test/hint";
import { JudgingHeaderActions, JudgingRoomSelect } from "./judging-live-bar";

(globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT =
  true;

vi.mock("@/lib/i18n", () => ({ useLocale: () => ({ t: (key: string) => key }) }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn() }) }));
vi.mock("./judging-source", () => ({ useJudgingSource: () => ({ demo: false }) }));

let container: HTMLDivElement;
let root: Root;
beforeEach(() => {
  container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
});
afterEach(() => {
  act(() => root.unmount());
  container.remove();
});

const room = {
  id: 4,
  name: "Main Hall",
  location: null,
  status: "paused",
  queue_name: "Best Use of AI in Public Transport",
  created_at: "",
  updated_at: "",
};

it("keeps the room inside its row and names it in full where it is cut (H29)", async () => {
  await act(async () =>
    root.render(
      <JudgingRoomSelect
        rooms={[room]}
        activeRoomId={4}
        roomsLoading={false}
        onSelectRoom={vi.fn()}
      />,
    ),
  );
  const trigger = getByRole(container, "combobox", { name: "roomLabel" });
  expect(await hintOf(trigger)).toBeNull();
  const value = trigger.querySelector('[data-slot="select-value"]')!;
  Object.defineProperty(value, "scrollWidth", { value: 400 });
  expect(await hintOf(trigger)).toBe("Main Hall, Best Use of AI in Public Transport");
  expect(trigger.className).toContain("max-w-full");
});

it("pauses the room only after confirming that called teams return to the queue (H35)", async () => {
  const onPause = vi.fn();
  await act(async () =>
    root.render(
      <JudgingHeaderActions
        hasRoom
        isPaused={false}
        canPause
        canJudge={false}
        canExport={false}
        challengeId={null}
        judgingForm={null}
        focusMode={false}
        onFocusModeChange={vi.fn()}
        windowOnLinks={false}
        onWindowOnLinksChange={vi.fn()}
        busy={null}
        onPause={onPause}
        onResume={vi.fn()}
      />,
    ),
  );
  const user = userEvent.setup();
  await act(async () => user.click(getByRole(container, "button", { name: "moreActions" })));
  await act(async () => user.click(getByRole(document.body, "menuitem", { name: "pauseRoom" })));
  expect(onPause).not.toHaveBeenCalled();
  const dialog = document.querySelector<HTMLElement>("[role=alertdialog]") as HTMLElement;
  expect(dialog.textContent).toContain("pauseRoomDescription");
  await act(async () => getByRole(dialog, "button", { name: "pauseRoom" }).click());
  expect(onPause).toHaveBeenCalledOnce();
});
