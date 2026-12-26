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
  teams: 12,
  shared: false,
  evaluationStarted: false,
} as unknown as QueueGroup;
const draw = {
  id: 41,
  teams: 12,
  wishes: { asked: 9, met: 8 },
  tightTeams: 1,
  longWaitTeams: 0,
  queues: [{ queueGroupId: 7, minutes: 130, finishesAt: null }],
};

const open = async (
  canAdmin = true,
  canRedraw = true,
  startsAt: string | null = "2020-01-10T09:00:00Z",
) => {
  screen.net.reply("GET /api/queue/groups", { groups: [queue] });
  screen.net.reply("GET /api/queue/draw", { canRedraw, draw });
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
    screen.net.reply("GET /api/queue/draw", { canRedraw: false, draw });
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
    await open(true, true, new Date(Date.now() + day).toISOString());
    await screen.shows(early);
    expect(pageText()).not.toContain(text("queuePlacesShownAtFirstCall"));
  });

  it("says that the first call shows them when there is no hour", async () => {
    await open(true, true, null);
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
