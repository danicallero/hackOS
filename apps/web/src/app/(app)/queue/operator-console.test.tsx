import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import type { RoomView } from "@/lib/queue";
import { QueueOperatorConsole } from "./operator-console";

const t = (key: string, values?: Record<string, unknown>) =>
  values ? `${key} ${JSON.stringify(values)}` : key;
vi.mock("@/lib/i18n", () => ({ useLocale: () => ({ t, language: "en" }) }));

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

function room(id: number, isPaused: boolean, waitingRepoIds: number[] = []): RoomView {
  return {
    room: { id, name: `Room ${id}`, location: null } as RoomView["room"],
    state: { is_paused: isPaused } as RoomView["state"],
    challenge: { id, title: `Challenge ${id}`, enterprise_name: "Sponsor", queue_group_id: id },
    active: null,
    called: [],
    next: waitingRepoIds.map(
      (repoId) => ({ id: repoId, repo_id: repoId, status: "waiting" }) as RoomView["next"][number],
    ),
    crossRoomSkips: [],
  };
}

function render(
  rooms: RoomView[],
  connection: { connected: boolean; hasConnected: boolean } = {
    connected: true,
    hasConnected: true,
  },
) {
  act(() =>
    root.render(
      <QueueOperatorConsole
        rooms={rooms}
        canOperate={false}
        connected={connection.connected}
        hasConnected={connection.hasConnected}
        onChanged={vi.fn()}
      />,
    ),
  );
}

const lanes = () =>
  [...container.querySelectorAll("section[data-room]")].map((lane) =>
    lane.getAttribute("aria-label"),
  );

it("keeps paused rooms on the board after the active ones, with a way to resume them (H35, #1675)", () => {
  render([room(2, true, [7, 8]), room(1, false), room(3, true, [9])]);

  expect(lanes()).toEqual(["Room 1", "Room 2", "Room 3"]);
  expect(container.textContent).toContain("roomStateActive");
  expect(container.textContent).toContain("roomStatePaused");
  expect(container.querySelector('a[href="/judging"]')?.textContent).toBe("queueOpenJudgingDesk");
});

it("counts active rooms and the teams queued across all rooms in the live bar (H29, H35)", () => {
  render([room(1, false, [7]), room(2, true, [7, 8])]);

  const bar = container.querySelector('[data-slot="live-bar"]');
  expect(bar?.querySelector('[data-figure="rooms"]')?.textContent).toBe(
    'queueRoomsActiveOf {"active":1,"total":2}',
  );
  expect(bar?.querySelector('[data-figure="queue"]')?.textContent).toBe("judgingQueue2");
});

it("offers no resume link when no room is paused (H35)", () => {
  render([room(1, false), room(2, false)]);

  expect(container.textContent).not.toContain("roomStatePaused");
  expect(container.querySelector('a[href="/judging"]')).toBeNull();
});

it("draws no box around a room: lanes, not cards (T6)", () => {
  render([room(1, false, [7])]);

  expect(container.querySelector('[data-slot="surface"]')).toBeNull();
  expect(container.querySelector('[data-slot="lane"]')).not.toBeNull();
});

it("does not announce reconnecting until the live feed has connected once", () => {
  render([room(1, false)], { connected: false, hasConnected: false });
  expect(container.querySelector('[role="status"]')).toBeNull();

  render([room(1, false)], { connected: false, hasConnected: true });
  expect(container.querySelector('[role="status"] > :not(.invisible)')?.textContent).toBe(
    "liveReconnecting",
  );
});
