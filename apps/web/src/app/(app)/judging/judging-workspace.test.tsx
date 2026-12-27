import { CAPABILITIES, type Capability } from "@hackos/shared/capabilities";
import { ERROR_REASONS } from "@hackos/shared/error-reasons";
import { act } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { SidebarProvider } from "@/components/ui/sidebar";
import type { RoomView } from "@/lib/queue";
import { apiFailure, json, type SentRequest } from "@/test/network";
import { queueEntry, roomView } from "@/test/room-view";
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

  it("opens for a sponsor's judge without any capability", async () => {
    await screen.open(desk, [], { isEnterpriseJudge: true });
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
    await screen.click("button", text("pauseRoom"));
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
    await screen.find("menuitemcheckbox", text("judgingExpanded"));
    expect(screen.has("menuitem", text("judgingExportEvaluations"))).toBe(offered);
  });

  const pace = {
    configuredPresentationSeconds: 450,
    configuredPreparationSeconds: 60,
    effectiveMinutesPerTeam: 7.5,
    autoAdjusted: false,
    pendingCount: 0,
  };

  it("names both configured times", async () => {
    screen.net.reply("GET /api/queue/rooms/3/pace", pace);
    await open(QUEUE_OPERATE);
    await screen.shows(`${text("presentationTime")}7.5 min`);
    expect(pageText()).toContain(`${text("preparationTime")}1 min`);
  });

  it.each([
    [4, text("presentationTimeShortened", { time: "4 min", configured: "7.5 min" })],
    [7.5, "7.5 min"],
  ])("with %s advised minutes, the presentation time reads %s", async (advised, expected) => {
    screen.net.reply("GET /api/queue/rooms/3/pace", {
      ...pace,
      effectiveMinutesPerTeam: advised,
      autoAdjusted: true,
    });
    await open(QUEUE_OPERATE);
    await screen.shows(text("preparationTime"));
    expect(pageText()).toContain(
      `${text("presentationTime")}${expected}${text("preparationTime")}`,
    );
  });

  /** One beside the times, one beside the teams at the door. */
  const queueLinks = () =>
    [...document.querySelectorAll(`a[aria-label="${text("changeInQueue")}"]`)].map((link) =>
      link.getAttribute("href"),
    );

  it.each([
    CAPABILITIES.QUEUE_ADMIN,
    CAPABILITIES.SPONSORS_MANAGE,
  ])("sends %s to the queue to change its times and the teams at the door", async (capability) => {
    screen.net.reply("GET /api/queue/rooms/3/pace", pace);
    await open(QUEUE_OPERATE, capability);
    await screen.shows(text("preparationTime"));
    expect(queueLinks()).toEqual(["/queue/queues/3", "/queue/queues/3"]);
  });

  it("sends a company to its own queues only", async () => {
    const rep = { isSponsorRep: true, isEnterpriseJudge: true };
    screen.net.reply("GET /api/queue/groups", { groups: [{ id: 3 }] });
    await screen.open(desk, [], rep);
    await screen.until(() => expect(queueLinks()).toEqual(["/queue/queues/3"]));
  });

  it("hides it from a company in another one's room, and from who only judges", async () => {
    screen.net.reply("GET /api/queue/groups", { groups: [{ id: 4 }] });
    await screen.open(desk, [], { isSponsorRep: true, isEnterpriseJudge: true });
    await screen.until(() =>
      expect(screen.net.sent.some(({ path }) => path === "/api/queue/groups")).toBe(true),
    );
    await screen.shows("Team 21");
    expect(queueLinks()).toEqual([]);
  });

  it("neither offers it nor asks for the queues to a judge without a company", async () => {
    await screen.open(desk, [], { isEnterpriseJudge: true });
    await screen.shows("Team 21");
    expect(queueLinks()).toEqual([]);
    expect(screen.net.sent.some(({ path }) => path === "/api/queue/groups")).toBe(false);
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
