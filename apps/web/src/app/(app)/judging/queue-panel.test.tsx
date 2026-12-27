import { fireEvent } from "@testing-library/dom";
import userEvent from "@testing-library/user-event";
import { act } from "react";
import { expect, it, vi } from "vitest";
import type { QueueEntry, RoomView } from "@/lib/queue";
import { setupReactRoot } from "@/test/react-root";
import { judgingAnchorSelector } from "./judging-anchors";
import { CalledEntryActions, QueuePanel } from "./queue-panel";

const t = (key: string) => key;
vi.mock("@/lib/i18n", () => ({ useLocale: () => ({ t }) }));

const dom = setupReactRoot();

const entry = { id: 4, repo_name: "Team", status: "waiting", position: 1 } as QueueEntry;

function render(
  access: { canOperate: boolean; canJudge: boolean },
  blocked = false,
  isPaused = false,
  capacity?: number,
) {
  const onManualCall = vi.fn();
  act(() =>
    dom.root.render(
      <QueuePanel
        view={
          {
            next: [entry],
            called: [],
            state: capacity && { max_in_waiting_area: capacity },
            crossRoomSkips: blocked
              ? [{ entryId: 4, reason: "busy", blockingRoomName: "Room 2" }]
              : [],
          } as unknown as RoomView
        }
        pace={null}
        isPaused={isPaused}
        toFinish={[]}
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
  const call = dom.container.querySelector<HTMLButtonElement>(judgingAnchorSelector("call", 4));
  return { call, onManualCall };
}

// H29, H37
it("lets a judge call a waiting team", () => {
  const { call, onManualCall } = render({ canOperate: false, canJudge: true });
  expect(call?.disabled).toBe(false);
  act(() => fireEvent.click(call as HTMLButtonElement));
  expect(onManualCall).toHaveBeenCalledWith(entry, "called");
});

// H30
it("says why a team cannot be called", () => {
  const { call } = render({ canOperate: true, canJudge: true }, true);
  expect(call?.disabled).toBe(true);
  expect(dom.container.textContent).toContain("judgingInOtherRoom");
});

// H35
it("offers no call while the room is paused", () => {
  const { call } = render({ canOperate: true, canJudge: true }, false, true);
  expect(call?.disabled).toBe(true);
});

// H29, H46
it("shows how many teams the door takes", () => {
  render({ canOperate: true, canJudge: true }, false, false, 3);
  expect(dom.container.textContent).toContain("0/3");
});

it("lets an operator remind a team to wait at the door again", async () => {
  const called = { ...entry, status: "called" } as QueueEntry;
  const onEntryAction = vi.fn();
  act(() =>
    dom.root.render(
      <CalledEntryActions
        entry={called}
        busy={null}
        canJudge={false}
        canOperate
        canAdmin={false}
        roomOccupied={false}
        minPosition={1}
        onEntryAction={onEntryAction}
        onMoveToPosition={vi.fn()}
      />,
    ),
  );
  const more = dom.container.querySelector<HTMLButtonElement>('button[aria-label="moreActions"]');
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
