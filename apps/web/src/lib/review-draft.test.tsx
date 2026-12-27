import type { Question } from "@hackos/shared/questions";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { setupBrowserStorage } from "@/test/memory-storage";
import {
  clearReviewDrafts,
  keepReviewEdits,
  type ReviewEdit,
  readReviewDraft,
  reconcileReviewEdits,
  reviewDraftKey,
  reviewPatch,
  setReviewDraftOwner,
  settleReviewDraft,
  storedReviewDrafts,
} from "./review-draft";

setupBrowserStorage();

const HOUR = 60 * 60_000;
const edit = (value: unknown, base: unknown = null, text = false): ReviewEdit => ({
  value,
  base,
  text,
});
const signIn = (userId: number, eventKey = "2026") => setReviewDraftOwner({ userId, eventKey });
const keyOf = (entryId: number) => reviewDraftKey(entryId) as string;
const keep = (entryId: number, edits: Record<string, ReviewEdit>) =>
  keepReviewEdits(keyOf(entryId), {
    entryId,
    team: "Team Lighthouse",
    edits: new Map(Object.entries(edits)),
  });

beforeEach(() => signIn(1));
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe("evaluation drafts in the browser (H36)", () => {
  it("belong to one person, one edition and one evaluation", () => {
    keep(501, { notes: edit("Clear demo", null, true) });
    expect(readReviewDraft(keyOf(502))).toBeNull();
    signIn(1, "2027");
    expect(storedReviewDrafts()).toEqual([]);
    signIn(1);
    expect(storedReviewDrafts().map(({ entryId }) => entryId)).toEqual([501]);
  });

  it("are removed when another person signs in, but survive an expired session", () => {
    keep(501, { notes: edit("Private", null, true) });
    setReviewDraftOwner(null);
    signIn(1);
    expect(storedReviewDrafts()).toHaveLength(1);
    signIn(2);
    expect(Object.keys(localStorage)).toEqual([]);
  });

  it("are removed on sign-out and after twelve hours", () => {
    vi.useFakeTimers();
    keep(501, { notes: edit("Private", null, true) });
    vi.setSystemTime(Date.now() + 13 * HOUR);
    signIn(1);
    expect(Object.keys(localStorage)).toEqual([]);
    keep(501, { notes: edit("Private", null, true) });
    clearReviewDrafts();
    expect(Object.keys(localStorage)).toEqual([]);
  });

  it("say so when the browser cannot keep them", () => {
    vi.spyOn(window.localStorage, "setItem").mockImplementation(() => {
      throw new DOMException("full", "QuotaExceededError");
    });
    expect(keep(501, { notes: edit("Private", null, true) })).toBe(false);
  });

  it("keep what was typed while an earlier value was being saved", () => {
    keep(501, { "scores.score": edit(7) });
    settleReviewDraft(keyOf(501), new Map([["scores.score", edit(6)]]));
    expect(readReviewDraft(keyOf(501))?.edits.get("scores.score")).toEqual(edit(7, 6));
    settleReviewDraft(keyOf(501), new Map([["scores.score", edit(7)]]));
    expect(Object.keys(localStorage)).toEqual([]);
  });
});

describe("a draft against the server's version (H36)", () => {
  const panel = [
    { key: "score", kind: "scale", min: 0, max: 10, required: false, label: { en: "Score" } },
  ] as unknown as Question[];
  const reconcile = (edits: Record<string, ReviewEdit>, review: object) =>
    reconcileReviewEdits(
      new Map(Object.entries(edits)),
      { scores: {}, notes: null, ...review },
      panel,
    );

  it("does not conflict with another judge's change to a different answer", () => {
    const result = reconcile({ "scores.score": edit(6) }, { notes: "Theirs" });
    expect(result.conflict).toBe(false);
    expect([...result.edits.keys()]).toEqual(["scores.score"]);
  });

  it("conflicts when the same answer changed, not because the evaluation is complete", () => {
    expect(reconcile({ "scores.score": edit(6) }, { scores: { score: 9 } }).conflict).toBe(true);
    expect(reconcile({ "scores.score": edit(6) }, { status: "submitted" }).conflict).toBe(false);
  });

  it("sends a cleared answer as null, so it does not stay scored", () => {
    const edits = new Map([
      ["scores.score", edit("", 6)],
      ["privateNotes", edit("Mine", null, true)],
    ]);
    expect(reviewPatch(edits)).toEqual({ scores: { score: null }, privateNotes: "Mine" });
  });

  it("has nothing left when the server already holds it", () => {
    const result = reconcile(
      { "scores.score": edit(6) },
      { scores: { score: 6 }, status: "submitted" },
    );
    expect(result).toEqual({ edits: new Map(), conflict: false, dropped: [] });
  });

  it("sets aside answers the form no longer accepts", () => {
    const result = reconcile({ "scores.gone": edit("Text", null, true), notes: edit("Kept") }, {});
    expect(result.dropped).toEqual([edit("Text", null, true)]);
    expect([...result.edits.keys()]).toEqual(["notes"]);
  });
});
