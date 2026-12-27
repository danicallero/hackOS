import { CAPABILITIES } from "@hackos/shared/capabilities";
import type { ReviewDetail } from "@hackos/shared/review-detail";
import { describe, expect, it, vi } from "vitest";
import { json } from "@/test/network";
import { pageText, setupScreen, text } from "@/test/screen";
import ReviewDetailPage from "./page";

vi.mock("next/navigation", async (original) => ({
  ...(await original<typeof import("next/navigation")>()),
  ...(await import("@/test/navigation-mock")),
  useParams: () => ({ entryId: "20" }),
}));

const screen = setupScreen();
const DETAIL = "/api/queue/reviews/20";
const criteria = [
  { key: "score", kind: "scale", min: 0, max: 10, required: true, label: { en: "Quality" } },
];
const sheet = (id: number, judge: number, name: string, score: number | null) => ({
  id,
  judge: { id: judge, name },
  shared: false,
  complete: score !== null,
  scores: score === null ? {} : { score },
  notes: null,
  total: null,
  updatedAt: "2026-01-01T10:00:00.000Z",
});

const open = (sheets: object[], patch: object = {}) => {
  screen.net.reply(`GET ${DETAIL}`, {
    entryId: 20,
    status: "completed",
    project: { id: 20, name: "Team 20", members: [] },
    scoring: "each_judge",
    review: {
      scores: { score: 7 },
      notes: null,
      total: null,
      status: "submitted",
      updatedAt: null,
    },
    sheets,
    challenge: { id: 1, title: "Challenge", criteria, appliedChallenges: [] },
    room: null,
    ...patch,
  } as unknown as ReviewDetail);
  screen.net.reply(`PATCH ${DETAIL}`, () => json({}));
  return screen.open(<ReviewDetailPage />, [CAPABILITIES.QUEUE_ADMIN]);
};
const headers = () =>
  [...document.querySelectorAll("table thead th")].map((cell) => cell.textContent);

describe("the evaluation page (H36, H46)", () => {
  it("puts every judge beside the result", async () => {
    await open([sheet(1, 7, "Ada", 8), sheet(2, 8, "Grace", null)]);
    await screen.shows("Quality");
    expect(headers()).toEqual([
      text("criterion"),
      text("reviewResult"),
      "Ada",
      `Grace (${text("evaluationUnfinished")})`,
    ]);
  });

  it("corrects one judge's evaluation and sends only what changed", async () => {
    await open([sheet(1, 7, "Ada", 8), sheet(2, 8, "Grace", 6)]);
    await screen.click("button", text("correctEvaluationOf", { judge: "Ada" }));
    await screen.click("button", "9");
    await screen.click("button", text("saveChanges"));
    await screen.until(() =>
      expect(screen.net.writes()).toEqual([
        [`PATCH ${DETAIL}`, { sheetId: 1, scores: { score: 9 } }],
      ]),
    );
  });

  it("lets an organiser add an evaluation of their own once", async () => {
    await open([sheet(1, 7, "Ada", 8)]);
    await screen.click("button", text("addMyEvaluation"));
    await screen.click("button", "5");
    await screen.click("button", text("saveChanges"));
    await screen.until(() =>
      expect(screen.net.writes()).toEqual([[`PATCH ${DETAIL}`, { scores: { score: 5 } }]]),
    );
  });

  it("does not offer it to who already has one, nor where nobody scores", async () => {
    await open([sheet(1, 1, "Me", 8)]);
    await screen.shows("Quality");
    expect(pageText()).not.toContain(text("addMyEvaluation"));
  });
});
