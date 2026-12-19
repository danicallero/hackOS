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

function render(rooms: RoomView[]) {
  act(() =>
    root.render(<QueueOperatorConsole rooms={rooms} canOperate={false} onChanged={vi.fn()} />),
  );
}

it("names the paused rooms beside the active ones, with their queued teams (H35, #1675)", () => {
  render([room(1, false), room(2, true, [7, 8]), room(3, true, [8])]);

  expect(container.textContent).toContain('queuePausedRoomNames {"rooms":"Room 2 and Room 3"}');
  expect(container.textContent).toContain('queueTeamsInQueue {"count":2}');
  expect(container.querySelector('a[href="/judging"]')?.textContent).toBe("queueGoToRooms");
});

it("adds nothing when no room is paused (H35)", () => {
  render([room(1, false), room(2, false)]);

  expect(container.textContent).not.toContain("queuePausedRoomNames");
  expect(container.querySelector('a[href="/judging"]')).toBeNull();
});
