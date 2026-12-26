import { type Question, validateAnswers } from "@hackos/shared/questions";
import { readLocal, writeLocal } from "@/lib/local-storage";
import { type Answers, answersTooLong } from "@/lib/question-answers";

/** H36: evaluation edits the server has not confirmed. `clearWebAccountData` also covers the prefix. */
const PREFIX = "hackos.review-draft.";
/** Private notes on a shared laptop: long enough for a night, too short for the next event. */
const MAX_AGE_MS = 12 * 60 * 60_000;

/** `base` is what the server held when the edit began: a different value there now is a conflict. */
export interface ReviewEdit {
  value: unknown;
  base: unknown;
  /** Text fields need a lease to be saved. */
  text: boolean;
}
/** Keyed as the server names them: `notes` or `scores.<question key>`. */
export type ReviewEdits = Map<string, ReviewEdit>;

export interface ReviewDraft {
  entryId: number;
  team: string;
  /** Review status when the first of these edits began. */
  status: string | null;
  edits: ReviewEdits;
}

export interface ReviewVersion {
  scores?: Record<string, unknown> | null;
  notes?: string | null;
  status: string | null;
}

export type ReviewConflict = "changed" | "submitted";

let owner: { userId: number; eventKey: string } | null = null;

function draftKeys(): string[] {
  try {
    return Object.keys(window.localStorage).filter((key) => key.startsWith(PREFIX));
  } catch {
    return [];
  }
}

function removeDraft(key: string): void {
  try {
    window.localStorage.removeItem(key);
  } catch {
    // Blocked storage holds no draft either.
  }
}

const ownerPrefix = (userId: number) => `${PREFIX}${userId}.`;

/** Only the session boundary calls this. Drafts of anyone else, and old ones, are removed. */
export function setReviewDraftOwner(next: { userId: number; eventKey: string } | null): void {
  owner = next;
  if (typeof window === "undefined") return;
  for (const key of draftKeys()) {
    // Reading an expired draft removes it.
    if (next && !key.startsWith(ownerPrefix(next.userId))) removeDraft(key);
    else readReviewDraft(key);
  }
}

export function clearReviewDrafts(): void {
  owner = null;
  for (const key of draftKeys()) removeDraft(key);
}

export function reviewDraftKey(entryId: number): string | null {
  return owner && `${ownerPrefix(owner.userId)}${owner.eventKey}.${entryId}`;
}

export function readReviewDraft(key: string): ReviewDraft | null {
  const raw = readLocal(key);
  if (raw === null) return null;
  try {
    const stored = JSON.parse(raw);
    if (Date.now() - stored.at < MAX_AGE_MS)
      return {
        entryId: stored.entryId,
        team: stored.team,
        status: stored.status,
        edits: new Map(stored.edits),
      };
  } catch {
    // An unreadable draft is removed like an expired one.
  }
  removeDraft(key);
  return null;
}

/** False when the browser did not keep it. */
export function writeReviewDraft(key: string, draft: ReviewDraft): boolean {
  if (draft.edits.size === 0) {
    removeDraft(key);
    return true;
  }
  const saved = writeLocal(
    key,
    JSON.stringify({ ...draft, edits: [...draft.edits], at: Date.now() }),
  );
  // What an earlier write left would come back as if it were the latest.
  if (!saved) removeDraft(key);
  return saved;
}

/** Another window may hold edits of the same evaluation, so only the given ones change. */
export function keepReviewEdits(key: string, draft: ReviewDraft): boolean {
  const stored = readReviewDraft(key);
  return writeReviewDraft(key, {
    ...draft,
    status: stored?.status ?? draft.status,
    edits: new Map([...(stored?.edits ?? []), ...draft.edits]),
  });
}

/** An answer typed again while its save was on the way stays pending over the saved one. */
export function withoutSavedEdits(edits: ReviewEdits, saved: ReviewEdits): ReviewEdits {
  const left: ReviewEdits = new Map();
  for (const [field, edit] of edits) {
    const sent = saved.get(field);
    if (!sent) left.set(field, edit);
    else if (!sameAnswer(sent.value, edit.value)) left.set(field, { ...edit, base: sent.value });
  }
  return left;
}

export function settleReviewDraft(key: string, saved: ReviewEdits, status: string | null): void {
  const stored = readReviewDraft(key);
  if (stored)
    writeReviewDraft(key, { ...stored, status, edits: withoutSavedEdits(stored.edits, saved) });
}

export function storedReviewDrafts(): ReviewDraft[] {
  if (!owner) return [];
  const prefix = `${ownerPrefix(owner.userId)}${owner.eventKey}.`;
  return draftKeys()
    .filter((key) => key.startsWith(prefix))
    .map(readReviewDraft)
    .filter((draft) => draft !== null);
}

const isEmpty = (value: unknown) =>
  value === undefined ||
  value === null ||
  value === "" ||
  (Array.isArray(value) && value.length === 0);

function sameAnswer(a: unknown, b: unknown): boolean {
  return (isEmpty(a) && isEmpty(b)) || JSON.stringify(a) === JSON.stringify(b);
}

const scoreKey = (field: string) => (field.startsWith("scores.") ? field.slice(7) : null);

export function reviewValue(review: ReviewVersion, field: string): unknown {
  const key = scoreKey(field);
  return key === null ? review.notes : review.scores?.[key];
}

export function reviewPatch(edits: ReviewEdits): { scores: Answers; notes?: unknown } {
  const scores: Answers = {};
  for (const [field, { value }] of edits) {
    const key = scoreKey(field);
    if (key !== null) scores[key] = value as Answers[string];
  }
  const notes = edits.get("notes");
  return { scores, ...(notes ? { notes: notes.value } : {}) };
}

/** What a submission adds: the answers the form shows and the server never received. */
export function unsentAnswers(panel: Question[], answers: Answers, review: ReviewVersion): Answers {
  const unsent: Answers = {};
  for (const { key, kind } of panel) {
    const answer = answers[key];
    if (kind === "short_text" || kind === "long_text" || answer === "") continue;
    if (answer !== undefined && review.scores?.[key] === undefined) unsent[key] = answer;
  }
  return unsent;
}

function fitsPanel(panel: Question[], field: string, value: unknown): boolean {
  const key = scoreKey(field);
  if (key === null) return true;
  const answers = { [key]: value } as Answers;
  // A text over the limit is still the judge's to shorten.
  return (
    answersTooLong(panel, answers).length > 0 ||
    validateAnswers(panel, answers, { requireAll: false }).length === 0
  );
}

/** Compares pending edits with what the server holds now. Without a panel every edit fits. */
export function reconcileReviewEdits(
  draft: Pick<ReviewDraft, "status" | "edits">,
  review: ReviewVersion,
  panel: Question[] = [],
): { edits: ReviewEdits; conflict: ReviewConflict | null; dropped: ReviewEdit[] } {
  const edits: ReviewEdits = new Map();
  const dropped: ReviewEdit[] = [];
  let changed = false;
  for (const [field, edit] of draft.edits) {
    const current = reviewValue(review, field);
    if (sameAnswer(current, edit.value)) continue;
    if (panel.length > 0 && !fitsPanel(panel, field, edit.value)) {
      dropped.push(edit);
      continue;
    }
    edits.set(field, edit);
    if (!sameAnswer(current, edit.base)) changed = true;
  }
  const submitted = review.status === "submitted" && draft.status !== "submitted";
  const conflict = submitted ? "submitted" : changed ? "changed" : null;
  return { edits, conflict: edits.size > 0 ? conflict : null, dropped };
}
