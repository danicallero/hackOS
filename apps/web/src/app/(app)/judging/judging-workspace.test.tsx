import { CAPABILITIES, type Capability } from "@hackos/shared/capabilities";
import { ERROR_REASONS } from "@hackos/shared/error-reasons";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { SidebarProvider } from "@/components/ui/sidebar";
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
});
