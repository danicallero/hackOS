import { type DayInput, judgingOutlook } from "@hackos/shared/judging-day";
import type { JudgingPlannerData } from "@hackos/shared/judging-plan";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { QueueGroup } from "@/lib/queue";
import { apiFailure } from "@/test/network";
import { pageText, setupScreen, text } from "@/test/screen";
import { QueuesPanel } from "../queues-panel";
import { QueuesWorkspace } from "./queues-workspace";

vi.mock("next/navigation", () => import("@/test/navigation-mock"));

const screen = setupScreen();
const onPlanning = vi.fn();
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
const planner: JudgingPlannerData = {
  eventKey: "demo",
  past: null,
  startsAt: "2027-02-28T10:00:00.000Z",
  endsAt: "2027-02-28T14:00:00.000Z",
  now: "2027-02-20T10:00:00.000Z",
  started: false,
  handoffMinutes: 5,
  projects: 12,
  submissionsOpen: false,
  people: null,
  peoplePerTeam: 3,
  defaults: { presentationMinutes: 5, preparationMinutes: 1, doorPlaces: 2 },
  queues: [
    {
      id: 7,
      name: "Accesibilidad",
      enterpriseId: 1,
      enterpriseName: "Marea Labs",
      mandatory: false,
      presentationMinutes: 5,
      preparationMinutes: 1,
      observed: null,
      doorPlaces: 2,
      placed: [],
      toPlace: Array.from({ length: 12 }, (_, index) => index + 1),
    },
  ],
  rooms: [
    {
      id: 11,
      name: "Aula 1",
      enterpriseId: 1,
      queueId: 7,
      doorPlaces: null,
      busy: false,
      stopped: false,
      inside: null,
    },
  ],
  sharedPeople: [],
};

const open = async ({
  canRedraw = true,
  startsAt = "2020-01-10T09:00:00Z",
  own = {},
}: {
  canRedraw?: boolean;
  startsAt?: string | null;
  own?: Partial<QueueGroup>;
} = {}) => {
  screen.net.reply("GET /api/queue/planner", planner);
  screen.net.reply("GET /api/queue/groups", { groups: [{ ...queue, ...own }] });
  screen.net.reply("GET /api/queue/draw", { canRedraw, draw });
  screen.net.reply("GET /api/queue/settings", { schedule_start_at: startsAt });
  await screen.open(<QueuesWorkspace revision={0} onPlanning={onPlanning} />);
  await screen.shows("Accesibilidad");
};

describe("the result of the draw (H29)", () => {
  it("says how it went", async () => {
    await open();
    await screen.shows(text("queueDrawWishesValue", { met: 8, asked: 9 }));
    await screen.shows("1 team");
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
    await open({ canRedraw: false });
    expect(screen.has("button", text("queueDrawAgain"))).toBe(false);
  });

  it("says that the rooms changed after the draw", async () => {
    await open();
    screen.net.reply("GET /api/queue/draw", { canRedraw: true, draw: { ...draw, outdated: true } });
    await screen.open(<QueuesWorkspace revision={1} onPlanning={onPlanning} />);
    await screen.shows(text("queueDrawOutdated"));
    expect(screen.has("button", text("queueDrawAgain"))).toBe(true);
  });
});

describe("the queues and the plan in one tab (H29, H46)", () => {
  const plan = () => screen.click("button", text("judgingPlanStartPlanning"));
  const fewer = async () => {
    await plan();
    await screen.type(text("judgingPlanTeamsOf", { queue: "Accesibilidad" }), "20");
  };

  it("is read without a field until somebody plans, and leaving changes nothing", async () => {
    await open();
    expect(document.querySelectorAll("input")).toHaveLength(0);
    expect(screen.has("button", text("judgingPlanAddQueue"))).toBe(false);
    await plan();
    await screen.shows(text("judgingPlanTrying"));
    expect(screen.has("button", text("judgingPlanStartPlanning"))).toBe(false);
    expect(document.querySelectorAll("input").length).toBeGreaterThan(0);
    await screen.click("button", text("judgingPlanLeave"));
    await screen.until(() => expect(document.querySelectorAll("input")).toHaveLength(0));
    expect(onPlanning).toHaveBeenLastCalledWith(false);
    expect(screen.net.writes()).toEqual([]);
  });

  it("starts a plan that can be thrown away", async () => {
    await open();
    expect(pageText()).not.toContain(text("judgingPlanTrying"));
    await fewer();
    await screen.shows(text("judgingPlanTrying"));
    expect(onPlanning).toHaveBeenLastCalledWith(true);
    // The number of teams is never written, so there is nothing to apply.
    expect(screen.has("button", text("judgingPlanApply"))).toBe(false);
    await screen.click("button", text("discardAction"));
    await screen.click("button", text("discardAction"));
    await screen.until(() => expect(pageText()).not.toContain(text("judgingPlanTrying")));
    expect(onPlanning).toHaveBeenLastCalledWith(false);
    expect(screen.net.writes()).toEqual([]);
  });

  it("generates the queue of the event while a plan is on", async () => {
    await open();
    await fewer();
    screen.net.reply("POST /api/queue/groups/7/generate", { inserted: 1, revived: 0 });
    await screen.click("button", text("rowActionsAria", { name: "Accesibilidad" }));
    await screen.click("menuitem", text("generateQueue"));
    await screen.until(() => expect(screen.net.writes()).toHaveLength(1));
    expect(JSON.stringify(screen.net.writes())).not.toContain("20");
    await screen.shows(text("judgingPlanTrying"));
  });

  it("still lists the queues when the times do not load", async () => {
    screen.net.reply("GET /api/queue/groups", { groups: [queue] });
    screen.net.reply("GET /api/queue/draw", { canRedraw: false, draw: null });
    screen.net.reply("GET /api/queue/planner", () => apiFailure(500, "internal"));
    await screen.open(<QueuesWorkspace revision={0} onPlanning={onPlanning} />);
    await screen.shows(text("judgingPlanSimulationFailed"));
    await screen.shows("Accesibilidad");
    expect(pageText()).not.toContain(text("judgingPlanTrying"));
  });

  it("asks for nothing of the plan for people who do not run the judging", async () => {
    screen.net.reply("GET /api/queue/groups", { groups: [queue] });
    await screen.open(<QueuesPanel />);
    await screen.shows("Accesibilidad");
    expect(screen.net.requests("GET /api/queue/planner")).toHaveLength(0);
    expect(screen.net.requests("GET /api/queue/draw")).toHaveLength(0);
  });
});

describe("when the teams will see their places (H38)", () => {
  const day = 24 * 60 * 60_000;

  it("gives the hour before the judging starts", async () => {
    await open({ startsAt: new Date(Date.now() + day).toISOString() });
    await screen.shows(text("queuePlacesShown"));
    expect(pageText()).not.toContain(text("queuePlacesShownAtFirstCall"));
  });

  it("says that the first call shows them when there is no hour", async () => {
    await open({ startsAt: null });
    await screen.shows(text("queuePlacesShownAtFirstCall"));
    expect(pageText()).toContain(text("queuePlacesShown"));
  });

  it("says nothing once they are shown", async () => {
    await open();
    await screen.until(() =>
      expect(screen.net.requests("GET /api/queue/settings")).toHaveLength(1),
    );
    expect(pageText()).not.toContain(text("queuePlacesShown"));
  });
});

describe("the end of a queue (H39)", () => {
  afterEach(() => vi.unstubAllGlobals());
  const clock = /\d{1,2}:\d{2}/g;
  const row = () => document.querySelector("[data-queue-row]")?.textContent ?? "";
  const answer = () => document.querySelector("[data-plan-answer]");

  it("waits for the days, and is the first hour of the answer", async () => {
    let play = () => {};
    vi.stubGlobal(
      "Worker",
      class {
        onmessage: (event: { data: unknown }) => void = () => {};
        postMessage(inputs: DayInput[]) {
          play = () => this.onmessage({ data: inputs.map(judgingOutlook) });
        }
        terminate() {}
      },
    );
    await open();
    await screen.shows(text("judgingPlanWorking"));
    expect(row()).not.toMatch(clock);
    expect(document.querySelector("[data-queue-row] [data-slot=skeleton]")).not.toBeNull();
    await screen.until(() => {
      play();
      expect(answer()?.getAttribute("data-plan-answer")).toBe("ready");
    });
    const [first] = answer()?.textContent?.match(clock) ?? [];
    expect(first).toBeDefined();
    expect(row().match(clock)).toEqual([first]);
  });

  it("is left out when it cannot be worked out", async () => {
    vi.stubGlobal("Worker", undefined);
    await open();
    await screen.shows(text("judgingPlanSimulationFailed"));
    expect(row()).not.toMatch(clock);
    expect(document.querySelector("[data-queue-row] [data-slot=skeleton]")).toBeNull();
  });
});
