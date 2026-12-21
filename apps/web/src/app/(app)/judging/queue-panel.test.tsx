import { fireEvent } from "@testing-library/dom";
import userEvent from "@testing-library/user-event";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import type { QueueEntry, RoomView } from "@/lib/queue";
import { judgingAnchorSelector } from "./judging-anchors";
import { CalledEntryActions, QueuePanel } from "./queue-panel";

const t = (key: string) => key;
vi.mock("@/lib/i18n", () => ({ useLocale: () => ({ t }) }));

(globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT =
  true;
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

const entry = { id: 4, repo_name: "Team", status: "waiting", position: 1 } as QueueEntry;

function render(
  access: { canOperate: boolean; canJudge: boolean },
  blocked = false,
  isPaused = false,
) {
  const onManualCall = vi.fn();
  act(() =>
    root.render(
      <QueuePanel
        view={
          {
            next: [entry],
            called: [],
            crossRoomSkips: blocked
              ? [{ entryId: 4, reason: "busy", blockingRoomName: "Room 2" }]
              : [],
          } as unknown as RoomView
        }
        pace={null}
        isPaused={isPaused}
        roomOccupied={false}
        {...access}
        canAdmin={false}
        busy={null}
        query=""
        results={[]}
        searching={false}
        searchDisabled={false}
        onQuery={vi.fn()}
        onManualCall={onManualCall}
        onEntryAction={vi.fn()}
        onMoveToPosition={vi.fn()}
        onAddTop={vi.fn()}
        onAddWaiting={vi.fn()}
        onReEnter={vi.fn()}
        onOpenReview={vi.fn()}
      />,
    ),
  );
  const call = container.querySelector<HTMLButtonElement>(judgingAnchorSelector("call", 4));
  return { call, onManualCall };
}

// The API lets a room's judges call a team too, sponsors' own judges included (H29, H37).
it("lets a judge call a waiting team", () => {
  const { call, onManualCall } = render({ canOperate: false, canJudge: true });
  expect(call?.disabled).toBe(false);
  act(() => fireEvent.click(call as HTMLButtonElement));
  expect(onManualCall).toHaveBeenCalledWith(entry, "called");
});

// H30: the busy team keeps its place and says why it cannot be called.
it("says why a team cannot be called", () => {
  const { call } = render({ canOperate: true, canJudge: true }, true);
  expect(call?.disabled).toBe(true);
  expect(container.textContent).toContain("judgingInOtherRoom");
});

// H35: nobody is called while the room is paused.
it("offers no call while the room is paused", () => {
  const { call } = render({ canOperate: true, canJudge: true }, false, true);
  expect(call?.disabled).toBe(true);
  expect(call?.title).toBe("roomIsPaused");
});

it("lets an operator remind a team to wait at the door again", async () => {
  const called = { ...entry, status: "called" } as QueueEntry;
  const onEntryAction = vi.fn();
  act(() =>
    root.render(
      <CalledEntryActions
        entry={called}
        busy={null}
        canJudge={false}
        canOperate
        canAdmin={false}
        onEntryAction={onEntryAction}
        onMoveToPosition={vi.fn()}
      />,
    ),
  );
  const more = container.querySelector<HTMLButtonElement>('button[aria-label="moreActions"]');
  const user = userEvent.setup();
  await act(async () => user.click(more as HTMLButtonElement));
  const reminder = [...document.body.querySelectorAll('[role="menuitem"]')].find(
    (item) => item.textContent === "queueRemindWaiting",
  );
  expect(reminder).not.toBeUndefined();
  await act(async () => user.click(reminder as HTMLElement));
  expect(onEntryAction).toHaveBeenCalledWith(
    called,
    "remind-waiting",
    undefined,
    "queueWaitingRoomReminderSent",
  );
});
