import { CAPABILITIES, type Capability } from "@hackos/shared/capabilities";
import { ERROR_REASONS } from "@hackos/shared/error-reasons";
import { act } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { SidebarProvider } from "@/components/ui/sidebar";
import type { EvaluatedEntry, RoomView } from "@/lib/queue";
import { apiFailure, json, type SentRequest } from "@/test/network";
import { attemptReview, queueEntry, roomView } from "@/test/room-view";
import { pageText, setupScreen, text } from "@/test/screen";
import { JudgingWorkspace } from "./judging-workspace";

vi.mock("next/navigation", () => import("@/test/navigation-mock"));

const screen = setupScreen();
const { QUEUE_OPERATE, JUDGE_PANEL, JUDGING_EXPORT } = CAPABILITIES;

beforeEach(() => {
  const view = roomView(3, {
    called: [queueEntry(20, "called")],
    next: [queueEntry(21, "waiting")],
    state: { is_paused: false, max_in_waiting_area: 2 } as RoomView["state"],
  });
  screen.net.reply("GET /api/queue/rooms", [view.room]);
  screen.net.reply("GET /api/challenges", { challenges: [] });
  screen.net.reply("GET /api/queue/rooms/3/view", view);
});

const desk = (
  <SidebarProvider>
    <JudgingWorkspace />
  </SidebarProvider>
);
const open = (...capabilities: Capability[]) => screen.open(desk, capabilities);

describe("the judging desk (H29, H30, H35, H40)", () => {
  it("is closed to who neither judges nor runs the queue, and reads nothing for them", async () => {
    await open(CAPABILITIES.JUDGING_EXPORT);
    await screen.shows(text("judgingAccessDeniedDesc"));
    expect(screen.net.sent.filter(({ path }) => path.startsWith("/api/queue"))).toEqual([]);
  });

  it("opens for a company's member without any capability", async () => {
    await screen.open(desk, [], { isSponsorRep: true });
    await screen.shows("Team 21");
    expect(pageText()).not.toContain(text("judgingAccessDeniedDesc"));
  });

  it("calls the team chosen to the room on screen", async () => {
    await open(QUEUE_OPERATE);
    await screen.click("button", text("call"));
    await screen.shows(text("teamCalled"));
    expect(screen.net.writes()).toEqual([
      [
        "POST /api/queue/entries/21/manual-call",
        {
          targetStatus: "called",
          roomId: 3,
          reason: "Manual queue selection",
          restConfirmed: false,
        },
      ],
    ]);
  });

  it("explains that a member is busy in another room", async () => {
    await open(QUEUE_OPERATE);
    screen.net.reply("POST /api/queue/entries/21/manual-call", () =>
      apiFailure(409, "conflict", { code: ERROR_REASONS.TEAM_MEMBER_BUSY }),
    );
    await screen.click("button", text("call"));
    await screen.shows(text("teamCallBlockedDescription"));
    expect(pageText()).not.toContain(text("teamCalled"));
  });

  const resting = { code: ERROR_REASONS.TEAM_RESTING, members: ["Iria", "Uxío"], minutesLeft: 3 };
  const askedAboutRest = async () => {
    screen.net.reply("POST /api/queue/entries/21/manual-call", ({ body }: SentRequest) =>
      (body as { restConfirmed: boolean }).restConfirmed
        ? json({})
        : apiFailure(409, "conflict", resting),
    );
    await open(QUEUE_OPERATE);
    await screen.click("button", text("call"));
    await screen.find("alertdialog", text("teamRestingTitle", { team: "Team 21" }));
  };
  const confirmations = () =>
    screen.net
      .requests("POST /api/queue/entries/21/manual-call")
      .map(({ body }) => (body as { restConfirmed: boolean }).restConfirmed);

  it("says who is resting and calls the team only if the person goes on (H30)", async () => {
    await askedAboutRest();
    expect(pageText()).toContain(
      text("teamRestingDescription", { people: "Iria and Uxío", count: 3 }),
    );
    expect(confirmations()).toEqual([false]);
    await screen.click("button", text("callAnyway"));
    await screen.shows(text("teamCalled"));
    expect(confirmations()).toEqual([false, true]);
  });

  it("leaves the team resting when the person cancels", async () => {
    await askedAboutRest();
    await screen.click("button", text("cancel"));
    expect(confirmations()).toEqual([false]);
    expect(pageText()).not.toContain(text("teamCalled"));
    expect(await screen.find("button", text("call"))).toHaveProperty("disabled", false);
  });

  it("shows the rest in the queue without taking the call away", async () => {
    screen.net.reply(
      "GET /api/queue/rooms/3/view",
      roomView(3, {
        next: [
          queueEntry(21, "waiting", { rest_ends_at: new Date(Date.now() + 170_000).toISOString() }),
        ],
      }),
    );
    await open(QUEUE_OPERATE);
    await screen.shows(text("teamRestingMinutes", { count: 3 }));
    expect(await screen.find("button", text("call"))).toHaveProperty("disabled", false);
  });

  it("records a no-show only after confirming it", async () => {
    await open(QUEUE_OPERATE);
    await screen.shows("Team 20");
    // The waiting team's menu is the last one; the called team's comes before it.
    const menus = document.querySelectorAll(`button[aria-label="${text("moreActions")}"]`);
    await screen.press(menus[menus.length - 2]);
    await screen.click("menuitem", text("noShow"));
    await screen.find("alertdialog", text("confirmNoShowTitle", { team: "Team 20" }));
    expect(screen.net.writes()).toEqual([]);
    await screen.click("button", text("noShow"));
    await screen.shows(text("noShowRecorded"));
    expect(screen.net.writes()).toEqual([
      ["POST /api/queue/entries/20/no-show", { reason: "No show" }],
    ]);
  });

  it("pauses the room only after confirming it", async () => {
    await open(JUDGE_PANEL);
    await screen.shows("Team 21");
    await screen.press(document.querySelectorAll(`[aria-label="${text("moreActions")}"]`)[0]);
    await screen.click("menuitem", text("pauseRoom"));
    await screen.find("alertdialog", text("pauseRoomTitle"));
    expect(screen.net.writes()).toEqual([]);
    await screen.click("button", text("pauseRoom"));
    await screen.shows(text("roomPaused"));
    expect(screen.net.writes()).toEqual([["POST /api/queue/rooms/3/pause", {}]]);
  });

  it.each([
    [[JUDGE_PANEL], false],
    [[JUDGE_PANEL, JUDGING_EXPORT], true],
  ])("with %s, exporting is offered: %s", async (capabilities, offered) => {
    await open(...capabilities);
    await screen.shows("Team 21");
    await screen.press(document.querySelectorAll(`[aria-label="${text("moreActions")}"]`)[0]);
    await screen.find("menuitem", text("judgingDemoMode"));
    expect(screen.has("menuitem", text("judgingExportEvaluations"))).toBe(offered);
  });

  const pace = {
    configuredPresentationSeconds: 450,
    configuredPreparationSeconds: 60,
    effectiveMinutesPerTeam: 7.5,
    autoAdjusted: false,
    pendingCount: 0,
  };

  it.each([
    [4, true],
    [7.5, false],
  ])("with %s advised minutes of 7.5, says the time was shortened: %s", async (advised, said) => {
    screen.net.reply("GET /api/queue/rooms/3/pace", {
      ...pace,
      effectiveMinutesPerTeam: advised,
      autoAdjusted: true,
      estimatedFinishAt: "2026-01-01T12:00:00.000Z",
    });
    await open(QUEUE_OPERATE);
    await screen.shows(text("queueStatsEstFinish"));
    const shortened = text("presentationTimeShortened", { time: "4 min", configured: "7.5 min" });
    expect(pageText().includes(shortened)).toBe(said);
  });

  const queueLinks = () =>
    [...document.querySelectorAll(`a[aria-label="${text("changeInQueue")}"]`)].map((link) =>
      link.getAttribute("href"),
    );

  it.each([
    CAPABILITIES.QUEUE_ADMIN,
    CAPABILITIES.SPONSORS_MANAGE,
  ])("sends %s to the queue to change its times", async (capability) => {
    await open(QUEUE_OPERATE, capability);
    await screen.until(() => expect(queueLinks()).toEqual(["/queue/queues/3"]));
  });

  it("sends a company to its own queues only", async () => {
    const rep = { isSponsorRep: true };
    screen.net.reply("GET /api/queue/groups", { groups: [{ id: 3 }] });
    await screen.open(desk, [], rep);
    await screen.until(() => expect(queueLinks()).toEqual(["/queue/queues/3"]));
  });

  it("hides it from a company in another one's room", async () => {
    screen.net.reply("GET /api/queue/groups", { groups: [{ id: 4 }] });
    await screen.open(desk, [], { isSponsorRep: true });
    await screen.until(() =>
      expect(screen.net.sent.some(({ path }) => path === "/api/queue/groups")).toBe(true),
    );
    await screen.shows("Team 21");
    expect(queueLinks()).toEqual([]);
  });
});

it("keeps each room's teams when an action ends after changing room (H29, #2120)", async () => {
  const rooms = [3, 4].map((id) => roomView(id, { next: [queueEntry(id * 10, "waiting")] }));
  screen.net.reply(
    "GET /api/queue/rooms",
    rooms.map(({ room }) => room),
  );
  for (const view of rooms) screen.net.reply(`GET /api/queue/rooms/${view.room.id}/view`, view);
  let finish!: () => void;
  screen.net.reply(
    "POST /api/queue/entries/30/manual-call",
    () =>
      new Promise((resolve) => {
        finish = () => resolve(json({}));
      }),
  );
  const change = async (to: string) => {
    await screen.click("combobox", text("roomLabel"));
    await screen.click("option", new RegExp(to));
  };
  await open(QUEUE_OPERATE);
  await screen.shows("Team 30");
  await screen.click("button", text("call"));
  await change("Room 4");
  await screen.shows("Team 40");
  await act(async () => finish());
  await screen.shows(text("teamCalled"));
  expect(pageText()).toContain("Team 40");

  await change("Room 3");
  await screen.shows("Team 30");
  expect(pageText()).not.toContain("Team 40");
});

describe("after the presentation (H33, H36, H37)", () => {
  const criteria = [
    { key: "score", kind: "scale", min: 0, max: 10, required: false, label: { en: "Score" } },
  ];
  const show = (patch: Partial<RoomView>, scoring = "each_judge") => {
    const view = roomView(3, patch);
    view.challenge = {
      ...view.challenge,
      judging_panel_criteria: criteria,
      scoring,
    } as RoomView["challenge"];
    screen.net.reply("GET /api/queue/rooms/3/view", view);
  };
  const ended = (id: number, review_status: EvaluatedEntry["review_status"]) =>
    ({
      ...queueEntry(id, "completed", { completed_at: "2026-01-01T10:00:00.000Z" }),
      review_status,
    }) as EvaluatedEntry;
  const form = () => document.querySelector<HTMLElement>("[data-question='score']");
  const bringIn = text("judgingBringInTeam", { team: "Team 30" });

  beforeEach(() => {
    for (const id of [20, 30]) {
      screen.net.reply(`GET /api/queue/entries/${id}/sessions`, []);
      screen.net.reply(`GET /api/queue/entries/${id}/review`, attemptReview());
    }
  });

  const formOpen = () =>
    screen.until(() => {
      const found = form();
      if (!found) throw new Error("No form yet");
      return found;
    });

  it("ends the presentation and keeps the same form open", async () => {
    show({ active: queueEntry(20, "presenting") });
    await open(JUDGE_PANEL);
    const field = await formOpen();
    screen.net.reply("POST /api/queue/entries/20/complete", () => {
      show({ next: [queueEntry(21, "waiting")], evaluated: [ended(20, "draft")] });
      return json({});
    });
    await screen.click("button", text("endPresentation"));
    await screen.shows(text("judgingPresentationOver"));
    expect(form()).toBe(field);
  });

  const door = [queueEntry(30, "called")];
  const showTeam30 = () =>
    show({ active: queueEntry(30, "in_room"), evaluated: [ended(20, "draft")] });

  it("offers the next team only once the presentation has ended", async () => {
    show({ active: queueEntry(20, "presenting"), called: door });
    await open(JUDGE_PANEL);
    const field = await formOpen();
    expect(screen.has("button", bringIn)).toBe(false);
    screen.net.reply("POST /api/queue/entries/20/complete", () => {
      show({ called: door, evaluated: [ended(20, "draft")] });
      return json({});
    });
    screen.net.reply("POST /api/queue/entries/30/bring-in", () => {
      showTeam30();
      return json({});
    });
    await screen.click("button", text("endPresentation"));
    await screen.find("button", bringIn);
    expect(form()).toBe(field);
    expect(screen.net.requests("POST /api/queue/entries/30/bring-in")).toEqual([]);
    await new Promise((resolve) => setTimeout(resolve, 1100));
    await screen.click("button", bringIn);
    await screen.find("button", text("startPresentation"));
    expect(form()).not.toBe(field);
  });

  it("sends the team inside back to the door only after confirming it", async () => {
    show({ active: queueEntry(20, "in_room") });
    await open(JUDGE_PANEL);
    await formOpen();
    await screen.press(document.querySelectorAll(`[aria-label="${text("moreActions")}"]`)[0]);
    await screen.click("menuitem", text("judgingSendTeamBack"));
    await screen.find("alertdialog", text("confirmSendBackTitle", { team: "Team 20" }));
    expect(screen.net.requests("POST /api/queue/entries/20/send-back")).toEqual([]);
    await screen.click("button", text("requeueWaitingRoom"));
    await screen.until(() =>
      expect(screen.net.requests("POST /api/queue/entries/20/send-back")).toHaveLength(1),
    );
  });

  it("shows no error when another judge ended the turn first", async () => {
    show({ active: queueEntry(20, "presenting"), called: door });
    await open(JUDGE_PANEL);
    await formOpen();
    screen.net.reply("POST /api/queue/entries/20/complete", () => {
      showTeam30();
      return apiFailure(409, "conflict", {});
    });
    await screen.click("button", text("endPresentation"));
    await screen.find("button", text("startPresentation"));
    expect(pageText()).not.toContain(text("queueActionFailed"));
  });

  it("shows the queue beside the form while a team is inside", async () => {
    show({ active: queueEntry(20, "presenting"), next: [queueEntry(21, "waiting")] });
    await open(JUDGE_PANEL);
    await formOpen();
    expect(pageText()).not.toContain("Team 21");
    await screen.click("tab", new RegExp(`^${text("judgingQueue")}`));
    await screen.shows("Team 21");
    await screen.click("tab", text("scoring"));
    await formOpen();
  });

  it("says before starting how long the next team has been at the door", async () => {
    const called_at = new Date(Date.now() - 4 * 60_000).toISOString();
    show({ active: queueEntry(20, "in_room"), called: [queueEntry(30, "called", { called_at })] });
    await open(JUDGE_PANEL);
    const waiting = text("judgingNextAtDoorFor", { team: "Team 30", count: 4 });
    await screen.until(() => expect(pageText()).toContain(waiting));
  });

  it("takes a judge who was reading another evaluation to the team that comes in", async () => {
    show({ called: door, evaluated: [ended(20, "submitted")] });
    await open(JUDGE_PANEL);
    await screen.click("button", text("open"));
    const field = await formOpen();
    screen.net.reply("POST /api/queue/entries/30/bring-in", () => {
      showTeam30();
      return json({});
    });
    await screen.click("button", bringIn);
    await screen.find("button", text("startPresentation"));
    await screen.until(() => expect(form()).not.toBeNull());
    expect(form()).not.toBe(field);
    expect(screen.has("button", text("judgingBackToTeam", { team: "Team 30" }))).toBe(false);
  });

  it("shows no form, and nothing to finish, where only the queue is used (H44)", async () => {
    show({ active: queueEntry(20, "presenting"), evaluated: [ended(30, null)] }, "none");
    await open(JUDGE_PANEL);
    await screen.shows("Team 20");
    await screen.find("button", text("endPresentation"));
    await screen.click("tab", new RegExp(`^${text("judgingQueue")}`));
    await screen.shows("Team 30");
    expect(form()).toBeNull();
    expect(pageText()).not.toContain(text("evaluationUnfinished"));
    expect(pageText()).not.toContain(text("judgingToFinish"));
    expect(screen.has("button", text("open"))).toBe(false);
  });

  it("names the team in the room when another evaluation is open, and goes to it", async () => {
    show({ active: queueEntry(30, "in_room"), evaluated: [ended(20, "submitted")] });
    await open(JUDGE_PANEL);
    await formOpen();
    await screen.click("tab", new RegExp(`^${text("judgingQueue")}`));
    await screen.click("button", text("open"));
    await screen.click("button", text("judgingBackToTeam", { team: "Team 30" }));
    await screen.until(() => expect(form()).not.toBeNull());
    expect(screen.has("button", text("judgingBackToTeam", { team: "Team 30" }))).toBe(false);
  });

  it("opens a finished evaluation without calling the team", async () => {
    show({ evaluated: [ended(20, "submitted")] });
    await open(JUDGE_PANEL);
    await screen.click("button", text("open"));
    await screen.until(() => expect(form()).not.toBeNull());
    expect(screen.net.writes().filter((write) => String(write).includes("manual-call"))).toEqual(
      [],
    );
  });

  it("calls a finished team back", async () => {
    show({ evaluated: [ended(20, "submitted")] });
    await open(JUDGE_PANEL);
    await screen.click("button", text("open"));
    await screen.click("button", text("callTeamBack"));
    await screen.shows(text("teamCalled"));
    expect(screen.net.requests("POST /api/queue/entries/20/manual-call")[0].body).toMatchObject({
      targetStatus: "called",
      roomId: 3,
    });
  });
});
