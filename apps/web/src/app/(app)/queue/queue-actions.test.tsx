import { act } from "react";
import { describe, expect, it, vi } from "vitest";
import type { MessageKey } from "@/lib/i18n";
import type { RepoChallenge } from "@/lib/queue";
import { apiFailure, json } from "@/test/network";
import { queueEntry, roomView } from "@/test/room-view";
import { pageText, setupScreen, text } from "@/test/screen";
import { AllRoomsMenu } from "./all-rooms-menu";
import { JudgingHoursNotice } from "./judging-hours-notice";
import { QueueOperatorConsole } from "./operator-console";
import { TeamQueueSearch } from "./team-queue-search";

vi.mock("next/navigation", () => import("@/test/navigation-mock"));

const screen = setupScreen();
const rooms = [
  roomView(1, { called: [queueEntry(20, "called")], next: [queueEntry(21, "waiting")] }),
];
type Sent = [route: string, body?: unknown];

describe("running the queue of every room (H29, H30, H34)", () => {
  const onChanged = vi.fn();
  const open = (which: "called" | "next", canOperate = true) => {
    onChanged.mockClear();
    return screen.open(
      <QueueOperatorConsole
        rooms={[{ ...rooms[0], called: [], next: [], [which]: rooms[0][which] }]}
        canOperate={canOperate}
        connected
        onChanged={onChanged}
      />,
    );
  };

  it.each<["called" | "next", MessageKey, MessageKey, Sent]>([
    ["called", "queueNotifyEntrance", "entranceNoticeSent", ["20/notify-enter"]],
    [
      "called",
      "queueMoveToEnd",
      "teamRequeued",
      ["20/requeue", { position: "bottom", reason: "Queue operations: sent to end" }],
    ],
    [
      "called",
      "toastMarkAbsent",
      "teamMarkedAbsent",
      ["20/no-show", { reason: "Queue operations: absent" }],
    ],
    [
      "next",
      "queueManualAdd",
      "teamAddedWaiting",
      [
        "21/manual-call",
        {
          targetStatus: "called",
          roomId: 1,
          reason: "Queue operations: manually added to waiting room",
          restConfirmed: false,
        },
      ],
    ],
    [
      "next",
      "queuePrioritize",
      "teamMovedTop",
      ["21/move-top", { reason: "Queue operations: prioritised" }],
    ],
    [
      "next",
      "queueMoveToEnd",
      "teamRequeued",
      ["21/move-to", { position: 999_999, reason: "Queue operations: sent to end" }],
    ],
  ])("%s team, %s", async (which, item, done, [route, body]) => {
    await open(which);
    await screen.click("button", text("moreActions"));
    await screen.click("menuitem", text(item));
    await screen.shows(text(done));
    expect(screen.net.writes()).toEqual([[`POST /api/queue/entries/${route}`, body]]);
    expect(onChanged).toHaveBeenCalledOnce();
  });

  it("reminds a called team and says when it could not", async () => {
    await open("called");
    screen.net.reply("POST /api/queue/entries/20/remind-waiting", () =>
      apiFailure(500, "internal"),
    );
    await screen.click("button", text("queueRemindWaiting"));
    await screen.shows(text("toastRemindTeam"));
    expect(pageText()).not.toContain(text("queueWaitingRoomReminderSent"));
    expect(onChanged).not.toHaveBeenCalled();
  });

  it("lets nobody act without permission to run the queue", async () => {
    await open("called", false);
    for (const name of ["queueRemindWaiting", "moreActions"] as const)
      expect(await screen.find("button", text(name))).toHaveProperty("disabled", true);
  });
});

describe("finding one team across the queues (H29, H31, H37)", () => {
  const membership = (repoId: number, patch: Partial<RepoChallenge> = {}): RepoChallenge => ({
    entry_id: repoId,
    repo_id: repoId,
    id: 1,
    title: `Queue of ${repoId}`,
    queue_group_id: 1,
    queue_name: null,
    status: "waiting",
    position: 4,
    called_at: null,
    eta_minutes: null,
    room_id: null,
    room_name: null,
    judging_rooms: [{ id: 1, name: "Room 1" }] as RepoChallenge["judging_rooms"],
    busy_room_id: null,
    busy_room_name: null,
    busy_status: null,
    eligible: true,
    ...patch,
  });
  const pick = async (id: number) => {
    await screen.type(text("queueTeamSearch"), `Team ${id}`);
    await screen.click("button", `Team ${id}`);
  };
  async function search(entry: RepoChallenge, canAdmin = false) {
    screen.net.reply("GET /api/queue/repos/21/challenges", [entry]);
    await screen.open(
      <TeamQueueSearch
        rooms={rooms}
        canOperate
        canAdmin={canAdmin}
        onChanged={() => {}}
        onClose={() => {}}
      />,
    );
    await pick(21);
    await screen.shows("Queue of 21");
  }

  it.each<[MessageKey, MessageKey, Partial<RepoChallenge>, Sent]>([
    [
      "queuePrioritize",
      "teamMovedTop",
      {},
      ["21/move-top", { reason: "Queue operations: moved team to top from team search" }],
    ],
    [
      "queueMoveToEnd",
      "teamRequeued",
      {},
      [
        "21/move-to",
        { position: 999_999, reason: "Queue operations: moved team to end from team search" },
      ],
    ],
    [
      "queueMoveToEnd",
      "teamRequeued",
      { status: "called" },
      [
        "21/requeue",
        { position: "bottom", reason: "Queue operations: moved team to end from team search" },
      ],
    ],
    [
      "queueDisqualify",
      "queueTeamDisqualified",
      {},
      ["21/disqualify", { reason: "Queue operations: disqualified from team search" }],
    ],
  ])("%s says %s", async (button, done, patch, [route, body]) => {
    await search(membership(21, patch), true);
    await screen.click("button", text(button));
    await screen.shows(text(done));
    expect(screen.net.writes()).toEqual([[`POST /api/queue/entries/${route}`, body]]);
  });

  it("calls the team to the room chosen", async () => {
    await search(membership(21));
    await screen.click("button", text("queueManualAdd"));
    await screen.click("menuitem", "Room 1");
    await screen.shows(text("teamAddedWaiting"));
    expect(screen.net.requests("POST /api/queue/entries/21/manual-call")[0].body).toMatchObject({
      targetStatus: "called",
      roomId: 1,
    });
  });

  it("marks a resting team and asks before calling it (H30)", async () => {
    await search(membership(21, { rest_ends_at: new Date(Date.now() + 110_000).toISOString() }));
    await screen.shows(text("teamRestingMinutes", { count: 2 }));
    screen.net.reply("POST /api/queue/entries/21/manual-call", () =>
      apiFailure(409, "conflict", { code: "team_resting", members: [], minutesLeft: 2 }),
    );
    await screen.click("button", text("queueManualAdd"));
    await screen.click("menuitem", "Room 1");
    await screen.find("alertdialog", text("teamRestingTitle", { team: "Team 21" }));
    await screen.click("button", text("cancel"));
    expect(screen.net.requests("POST /api/queue/entries/21/manual-call")).toHaveLength(1);
  });

  it("offers disqualifying only to who administers the queue", async () => {
    await search(membership(21));
    expect(screen.has("button", text("queueMoveToEnd"))).toBe(true);
    expect(screen.has("button", text("queueDisqualify"))).toBe(false);
  });

  it("does not move a team that is being evaluated elsewhere", async () => {
    await search(membership(21, { busy_status: "in_room", busy_room_id: 2, busy_room_name: "B" }));
    expect(await screen.find("button", text("queuePrioritize"))).toHaveProperty("disabled", true);
    await screen.shows(text("queueActionBlockedBusy"));
  });

  it("tells staff the wait and the event's time of the call (H38)", async () => {
    await search(membership(21, { eta_minutes: 24 }));
    expect(pageText()).toMatch(/~24 min, .*\d\d:\d[05]/);
  });

  it("never lists one team's queues under another team", async () => {
    let answerFirst!: (response: Response) => void;
    await search(membership(21));
    screen.net.reply(
      "GET /api/queue/repos/20/challenges",
      () =>
        new Promise<Response>((resolve) => {
          answerFirst = resolve;
        }),
    );
    await pick(20);
    await pick(21);
    await screen.shows("Queue of 21");
    answerFirst(Response.json([membership(20)]));
    // Long enough for the late answer to be read and drawn.
    await act(async () => new Promise((resolve) => setTimeout(resolve, 20)));
    await screen.shows("Queue of 21");
    expect(pageText()).not.toContain("Queue of 20");
  });
});

const pausedRoom = (id: number) =>
  roomView(id, { state: { is_paused: true } as ReturnType<typeof roomView>["state"] });

describe("one room of the list (H35)", () => {
  const onChanged = vi.fn();
  const open = (view: ReturnType<typeof roomView>) => {
    onChanged.mockClear();
    // A judge may pause a room without running its queue.
    return screen.open(
      <QueueOperatorConsole rooms={[view]} canOperate={false} connected onChanged={onChanged} />,
    );
  };

  it("asks before pausing, naming the room", async () => {
    await open(roomView(1));
    await screen.click("button", text("pauseRoom"));
    await screen.shows(text("pauseRoomQuestion", { room: "Room 1" }));
    expect(screen.net.writes()).toEqual([]);
    await screen.click("button", text("pauseRoom"));
    await screen.shows(text("roomPaused"));
    expect(screen.net.writes()).toEqual([["POST /api/queue/rooms/1/pause", {}]]);
    expect(onChanged).toHaveBeenCalledOnce();
  });

  it("resumes in one press", async () => {
    await open(pausedRoom(3));
    await screen.click("button", text("resumeRoom"));
    await screen.shows(text("roomResumed"));
    expect(screen.net.writes()).toEqual([["POST /api/queue/rooms/3/resume", {}]]);
    expect(onChanged).toHaveBeenCalledOnce();
  });

  it("says when it could not", async () => {
    await open(pausedRoom(3));
    screen.net.reply("POST /api/queue/rooms/3/resume", () => apiFailure(500, "internal"));
    await screen.click("button", text("resumeRoom"));
    await screen.shows(text("apiErrorServer"));
    expect(onChanged).not.toHaveBeenCalled();
  });
});

describe("outside the judging hours (H35, H39)", () => {
  const HOUR = 3_600_000;
  const open = (start: number | null, end: number | null) => {
    const at = (hours: number | null) =>
      hours === null ? null : new Date(Date.now() + hours * HOUR).toISOString();
    screen.net.reply("GET /api/queue/settings", {
      schedule_start_at: at(start),
      schedule_end_at: at(end),
    });
    return screen.open(<JudgingHoursNotice canEdit />);
  };
  const before = text("judgingHoursNotStarted").split("{")[0];
  const after = text("judgingHoursOver").split("{")[0];

  it.each([
    ["before they start", 1, 2, before],
    ["once they are over", -2, -1, after],
  ])("says that open rooms call nobody %s", async (_, start, end, message) => {
    await open(start, end);
    await screen.shows(message);
  });

  it.each([
    ["during them", -1, 1],
    ["without any", null, null],
  ])("says nothing %s", async (_, start, end) => {
    await open(start, end);
    await vi.waitFor(() => expect(screen.net.requests("GET /api/queue/settings")).toHaveLength(1));
    expect(pageText()).not.toContain(before);
    expect(pageText()).not.toContain(after);
  });
});

describe("every room at once (H35)", () => {
  const onChanged = vi.fn();
  const open = (views: ReturnType<typeof roomView>[]) => {
    onChanged.mockClear();
    return screen.open(<AllRoomsMenu rooms={views} onChanged={onChanged} />);
  };
  const choose = async (item: MessageKey) => {
    await screen.click("button", text("moreActions"));
    await screen.click("menuitem", text(item));
  };

  it("says how many rooms change, and how many did", async () => {
    await open([roomView(1), roomView(2), pausedRoom(3)]);
    screen.net.reply("POST /api/queue/rooms/pause-all", () => json({ roomIds: [1] }));
    await choose("pauseAllRooms");
    await screen.shows(text("pauseRoomsTitle", { count: 2 }));
    expect(screen.net.writes()).toEqual([]);
    await screen.click("button", text("pauseAllRooms"));
    await screen.shows(text("roomsPausedOne", { count: 1 }));
    expect(screen.net.writes()).toEqual([["POST /api/queue/rooms/pause-all", {}]]);
    expect(onChanged).toHaveBeenCalledOnce();
  });

  it("keeps the question open after a failure, to try again", async () => {
    await open([pausedRoom(1)]);
    screen.net.reply("POST /api/queue/rooms/resume-all", () => apiFailure(500, "internal"));
    await choose("resumeAllRooms");
    await screen.click("button", text("resumeAllRooms"));
    await screen.shows(text("resumeRoomsTitleOne", { count: 1 }));
    expect(onChanged).not.toHaveBeenCalled();
    screen.net.reply("POST /api/queue/rooms/resume-all", () => json({ roomIds: [1] }));
    await screen.click("button", text("resumeAllRooms"));
    await screen.shows(text("roomsResumedOne", { count: 1 }));
  });
});
