import { CAPABILITIES } from "@hackos/shared/capabilities";
import { act } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import ReviewDetailPage from "@/app/(app)/queue/reviews/[entryId]/page";
import { LanguageSelect } from "@/components/common/language-select";
import { SidebarProvider } from "@/components/ui/sidebar";
import { languageName, translateMessage } from "@/lib/i18n";
import type { RoomView } from "@/lib/queue";
import { clearReviewDrafts, keepReviewEdits, setReviewDraftOwner } from "@/lib/review-draft";
import { notifySignOut } from "@/lib/sign-out-events";
import { apiFailure, json } from "@/test/network";
import { queueEntry, roomView } from "@/test/room-view";
import { setupScreen, text } from "@/test/screen";
import { JudgingWorkspace } from "./judging-workspace";

vi.mock("next/navigation", async (original) => ({
  ...(await original<typeof import("next/navigation")>()),
  ...(await import("@/test/navigation-mock")),
  useParams: () => ({ entryId: "20" }),
}));

const screen = setupScreen();
const REVIEW = "/api/queue/entries/20/review";
const criteria = [
  { key: "score", kind: "scale", min: 0, max: 10, required: false, label: { en: "Score" } },
];
const server = { scores: {} as Record<string, unknown>, notes: null, status: "draft" };

function desk(active: boolean) {
  const view = roomView(3, { active: active ? queueEntry(20, "presenting") : null });
  view.challenge = { ...view.challenge, judging_panel_criteria: criteria } as RoomView["challenge"];
  screen.net.reply("GET /api/queue/rooms", [view.room]);
  screen.net.reply("GET /api/queue/rooms/3/view", view);
  return screen.open(
    <SidebarProvider>
      <LanguageSelect />
      <JudgingWorkspace />
    </SidebarProvider>,
    [CAPABILITIES.JUDGE_PANEL],
  );
}

/** What an earlier visit left in this browser. */
function leaveDraft(userId = 1) {
  setReviewDraftOwner({ userId, eventKey: "current" });
  keepReviewEdits(`hackos.review-draft.${userId}.current.20`, {
    entryId: 20,
    team: "Team 20",
    status: "draft",
    edits: new Map([["scores.score", { value: 6, base: null, text: false }]]),
  });
}
const blockStorage = () =>
  Object.defineProperty(window, "localStorage", {
    configurable: true,
    get: () => {
      throw new DOMException("blocked", "SecurityError");
    },
  });
const drafts = () => Object.keys(localStorage).filter((key) => key.includes("review-draft"));
const saves = () => screen.net.requests(`PATCH ${REVIEW}`).map(({ body }) => body);
const pressed = (value: string) =>
  screen.until(async () => {
    const button = await screen.find("button", value);
    expect(button.getAttribute("aria-pressed")).toBe("true");
  });

beforeEach(() => {
  clearReviewDrafts();
  for (const list of ["review/versions", "review/leases", "sessions"])
    screen.net.reply(`GET /api/queue/entries/20/${list}`, []);
  screen.net.reply(`GET ${REVIEW}`, server);
  screen.net.reply(`PATCH ${REVIEW}`, () => {
    const saved = { ...server, scores: { score: 6 } };
    screen.net.reply(`GET ${REVIEW}`, saved);
    return json(saved);
  });
});

describe("a judge's unsaved evaluation (H36)", () => {
  it("comes back on return and is forgotten once saved", async () => {
    leaveDraft();
    await desk(true);
    await pressed("6");
    await screen.until(() => expect(saves()).toEqual([{ scores: { score: 6 }, submit: false }]));
    await screen.until(() => expect(drafts()).toEqual([]));
  });

  it("asks before replacing a newer answer", async () => {
    leaveDraft();
    screen.net.reply(`GET ${REVIEW}`, { ...server, scores: { score: 9 } });
    await desk(true);
    await screen.shows(text("evaluationConflictDescription"));
    expect(saves()).toEqual([]);
    await screen.click("button", text("keepMyEvaluation"));
    await screen.until(() => expect(saves()).toHaveLength(1));
    await screen.until(() => expect(drafts()).toEqual([]));
  });

  it("is saved from the desk when the team has already left", async () => {
    leaveDraft();
    await desk(false);
    await screen.until(() => expect(saves()).toEqual([{ scores: { score: 6 }, submit: false }]));
    expect(drafts()).toEqual([]);
  });

  it("is offered at the desk when someone else submitted the evaluation", async () => {
    leaveDraft();
    screen.net.reply(`GET ${REVIEW}`, { ...server, status: "submitted" });
    await desk(false);
    await screen.shows(text("evaluationSubmittedElsewhere"));
    await screen.shows("Team 20");
    expect(saves()).toEqual([]);
    await screen.click("button", text("discardMyEvaluation"));
    expect(drafts()).toEqual([]);
  });

  it("stays when the server cannot be reached, and goes on sign-out", async () => {
    leaveDraft();
    screen.net.reply(`PATCH ${REVIEW}`, () => apiFailure(503, "unavailable"));
    await desk(true);
    await screen.shows(text("retry"));
    expect(drafts()).toHaveLength(1);
    await act(async () => notifySignOut());
    expect(drafts()).toEqual([]);
  });

  it("is never shown to another person", async () => {
    leaveDraft(2);
    await desk(true);
    await screen.find("button", "6");
    expect(drafts()).toEqual([]);
    expect(saves()).toEqual([]);
  });

  it("survives a change of language, even when nothing can store it (H50)", async () => {
    blockStorage();
    screen.net.reply(`PATCH ${REVIEW}`, () => apiFailure(503, "unavailable"));
    await desk(true);
    await screen.click("button", "6");
    await screen.until(() => expect(saves()).toHaveLength(1));
    const reads = screen.net.requests(`GET ${REVIEW}`).length;

    screen.net.reply("PATCH /api/me", {});
    screen.net.reply("GET /api/me", {
      id: 1,
      language: "gl",
      capabilities: [CAPABILITIES.JUDGE_PANEL],
      hasEventAccess: true,
    });
    await screen.click("button", /: EN$/);
    await screen.click("menuitemradio", languageName("gl"));
    await screen.shows(translateMessage("gl", "retry"));
    await screen.until(() => expect(screen.net.requests("GET /api/me")).toHaveLength(2));
    await pressed("6");
    expect(screen.net.requests(`GET ${REVIEW}`)).toHaveLength(reads);
  });

  it("is still saved when the browser blocks storage", async () => {
    blockStorage();
    await desk(true);
    await screen.click("button", "6");
    await screen.until(() => expect(saves()).toEqual([{ scores: { score: 6 }, submit: false }]));
  });
});

describe("the evaluation page (H36, H46)", () => {
  const DETAIL = "/api/queue/reviews/20";
  const open = (review: object) => {
    screen.net.reply(`GET ${DETAIL}`, {
      entryId: 20,
      status: "completed",
      project: { id: 20, name: "Team 20", members: [] },
      review: { ...server, updatedAt: null, ...review },
      challenge: { id: 1, title: "Challenge", criteria, appliedChallenges: [] },
      room: null,
      versions: [],
    });
    return screen.open(<ReviewDetailPage />, [CAPABILITIES.QUEUE_ADMIN]);
  };

  it("brings the edits back and sends only them", async () => {
    leaveDraft();
    screen.net.reply(`PATCH ${DETAIL}`, { ...server, scores: { score: 6 } });
    await open({ notes: "Theirs" });
    await pressed("6");
    await screen.click("button", text("saveDraft"));
    await screen.until(() =>
      expect(screen.net.writes()).toEqual([
        [`PATCH ${DETAIL}`, { scores: { score: 6 }, submit: false }],
      ]),
    );
    await screen.until(() => expect(drafts()).toEqual([]));
  });

  it("asks when the evaluation was submitted meanwhile", async () => {
    leaveDraft();
    await open({ status: "submitted", scores: { score: 9 } });
    await screen.shows(text("evaluationSubmittedElsewhere"));
    await screen.click("button", text("loadLatestEvaluation"));
    await pressed("9");
    expect(screen.net.writes()).toEqual([]);
    expect(drafts()).toEqual([]);
  });
});
