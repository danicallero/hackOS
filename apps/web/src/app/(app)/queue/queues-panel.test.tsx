import { describe, expect, it, vi } from "vitest";
import type { QueueGroup } from "@/lib/queue";
import { apiFailure } from "@/test/network";
import { pageText, setupScreen, text } from "@/test/screen";
import { QueuesPanel } from "./queues-panel";

vi.mock("next/navigation", () => import("@/test/navigation-mock"));

const screen = setupScreen();
const queue = {
  id: 7,
  enterpriseId: 1,
  enterpriseName: "Marea Labs",
  displayName: "Accesibilidad",
  challenges: [{ id: 3, title: "Accesibilidad" }],
  rooms: [],
  evaluatedTeams: 0,
  totalTeams: 0,
  shared: false,
  evaluationStarted: false,
} as unknown as QueueGroup;
const draw = {
  id: 41,
  teams: 12,
  wishes: { asked: 9, met: 8 },
  tightTeams: 1,
  longWaitTeams: 0,
  outdated: false,
};
const planned = {
  queueGroupId: 7,
  teams: 12,
  rooms: 1,
  freeRooms: 0,
  minutes: 130,
  finishesAt: null as string | null,
  endsLate: false,
  roomsNeeded: null as number | null,
};
const planWith = (over: Partial<typeof planned> = {}, last: object | null = null) => ({
  queues: [{ ...planned, ...over }],
  last,
});

const open = async (
  canAdmin = true,
  canRedraw = true,
  over: object = {},
  startsAt: string | null = "2020-01-10T09:00:00Z",
) => {
  screen.net.reply("GET /api/queue/groups", { groups: [queue] });
  screen.net.reply("GET /api/queue/draw", { canRedraw, plan: planWith(), draw, ...over });
  screen.net.reply("GET /api/queue/settings", { schedule_start_at: startsAt });
  await screen.open(<QueuesPanel canAdmin={canAdmin} revision={0} />);
  await screen.shows("Accesibilidad");
};

describe("the result of the draw (H29)", () => {
  it("says how it went and when each queue ends", async () => {
    await open();
    await screen.shows(text("queueDrawWishesValue", { met: 8, asked: 9 }));
    await screen.shows("1 team");
    await screen.shows(text("queueDrawLength"));
    await screen.shows("2 h 10 min");
    expect(screen.has("button", text("queueDrawAgain"))).toBe(true);
  });

  it("draws again only after a confirmation, naming the draw on screen", async () => {
    await open();
    const reads = screen.net.requests("GET /api/queue/draw").length;
    await screen.click("button", text("queueDrawAgain"));
    await screen.shows(text("queueDrawAgainDescription"));
    expect(screen.net.writes()).toEqual([]);
    await screen.click("button", text("queueDrawAgain"));
    await screen.shows(text("queueDrawDone"));
    expect(screen.net.writes()).toEqual([["POST /api/queue/draw/redo", { drawId: 41 }]]);
    expect(screen.net.requests("GET /api/queue/draw")).toHaveLength(reads + 1);
  });

  it("explains a refusal and shows the current result", async () => {
    await open();
    screen.net.reply("POST /api/queue/draw/redo", () =>
      apiFailure(409, "conflict", { code: "queue_draw_started" }),
    );
    await screen.click("button", text("queueDrawAgain"));
    screen.net.reply("GET /api/queue/draw", { canRedraw: false, plan: null, draw });
    await screen.click("button", text("queueDrawAgain"));
    await screen.shows(text("apiError_queue_draw_started"));
    await screen.until(() => expect(pageText()).not.toContain(text("queueDrawWishes")));
  });

  it("is not offered after the first call", async () => {
    await open(true, false);
    expect(screen.has("button", text("queueDrawAgain"))).toBe(false);
  });

  it("is not even asked for by people who cannot draw", async () => {
    await open(false);
    expect(screen.has("button", text("queueDrawAgain"))).toBe(false);
    expect(screen.net.requests("GET /api/queue/draw")).toHaveLength(0);
  });
});

describe("when the teams will see their places (H38)", () => {
  const day = 24 * 60 * 60_000;
  const early = text("queuePlacesShownAt").split("{")[0]!;

  it("gives the hour before the judging starts", async () => {
    await open(true, true, {}, new Date(Date.now() + day).toISOString());
    await screen.shows(early);
    expect(pageText()).not.toContain(text("queuePlacesShownAtFirstCall"));
  });

  it("says that the first call shows them when there is no hour", async () => {
    await open(true, true, {}, null);
    await screen.shows(text("queuePlacesShownAtFirstCall"));
    expect(pageText()).not.toContain(early);
  });

  it("says nothing once they are shown", async () => {
    await open();
    await screen.until(() =>
      expect(screen.net.requests("GET /api/queue/settings")).toHaveLength(1),
    );
    expect(pageText()).not.toContain(early);
    expect(pageText()).not.toContain(text("queuePlacesShownAtFirstCall"));
  });
});

describe("the rooms of each queue (H39)", () => {
  const beforeTheDraw = (over: Partial<typeof planned>, last: object | null = null) =>
    open(true, false, { draw: null, plan: planWith(over, last) });

  it("says when it ends before the draw, and nothing else when its rooms are enough", async () => {
    await beforeTheDraw({});
    await screen.shows("2 h 10 min");
    await screen.shows("0/12");
    expect(pageText()).not.toContain(text("queuePlanNoRoom"));
    expect(pageText()).not.toContain(text("queuePlanLateAnyway"));
  });

  it.each([
    ["no room", { rooms: 0 }, null, text("queuePlanNoRoom")],
    ["free rooms", { rooms: 0, freeRooms: 2 }, null, text("queuePlanNoRoomFree", { count: 2 })],
    ["a late end", { endsLate: true, roomsNeeded: 3 }, null, text("queuePlanLate", { count: 3 })],
    ["no way to end in time", { endsLate: true }, null, text("queuePlanLateAnyway")],
    [
      "the last one",
      {},
      { queueGroupId: 7, roomsToCatchUp: 4 },
      text("queuePlanLast", { count: 4 }),
    ],
  ])("warns about %s and still lets the operator go on", async (_name, over, last, message) => {
    await beforeTheDraw(over, last);
    await screen.shows(message);
    expect(pageText().includes("2 h 10 min")).toBe(!("rooms" in over));
  });

  it("keeps the column of the end without rooms, so the tables of all companies line up", async () => {
    const wide = vi.spyOn(HTMLElement.prototype, "clientWidth", "get").mockReturnValue(1200);
    try {
      await beforeTheDraw({ rooms: 0 });
      await screen.shows(text("queueDrawLength"));
      expect(pageText()).not.toContain("2 h 10 min");
    } finally {
      wide.mockRestore();
    }
  });

  it("says that the rooms changed after the draw", async () => {
    await open(true, true, { draw: { ...draw, outdated: true } });
    await screen.shows(text("queueDrawOutdated"));
    expect(screen.has("button", text("queueDrawAgain"))).toBe(true);
  });
});
