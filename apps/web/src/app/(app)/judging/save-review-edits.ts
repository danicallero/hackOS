// H36, #1014

import {
  type ReviewConflict,
  type ReviewDraft,
  type ReviewEdits,
  reconcileReviewEdits,
  reviewDraftKey,
  reviewPatch,
  settleReviewDraft,
} from "@/lib/review-draft";
import type { JudgingApi } from "./judging-source";

export function leasedFields(edits: ReviewEdits): string[] {
  return [...edits].filter(([, edit]) => edit.text).map(([field]) => field);
}

const saving = new Map<number, Promise<unknown>>();

async function saveOnce(
  api: JudgingApi,
  entryId: number,
  draft: Pick<ReviewDraft, "status" | "edits">,
  overwrite: boolean,
): Promise<ReviewConflict | null> {
  const key = reviewDraftKey(entryId);
  const review = await api.getReview(entryId);
  const { edits, conflict } = reconcileReviewEdits(draft, review);
  if (conflict && !overwrite) return conflict;
  if (edits.size > 0) {
    const textFields = leasedFields(edits);
    for (const field of textFields) await api.acquireReviewFieldLease(entryId, field);
    await api.saveReview(entryId, { ...reviewPatch(edits), submit: false });
    for (const field of textFields)
      await api.releaseReviewFieldLease(entryId, field).catch(() => undefined);
  }
  if (key !== null) settleReviewDraft(key, draft.edits, review.status);
  return null;
}

/**
 * Saves edits whose form is no longer open. One attempt only: a field leased by another judge
 * rejects it. A conflict saves nothing unless `overwrite` is the judge's own choice.
 */
export async function saveReviewEdits(
  api: JudgingApi,
  entryId: number,
  draft: Pick<ReviewDraft, "status" | "edits">,
  { overwrite = false }: { overwrite?: boolean } = {},
): Promise<ReviewConflict | null> {
  // Two saves of one evaluation would release each other's leases.
  const previous = saving.get(entryId);
  const current = (async () => {
    await previous?.catch(() => undefined);
    return saveOnce(api, entryId, draft, overwrite);
  })();
  saving.set(entryId, current);
  try {
    return await current;
  } finally {
    if (saving.get(entryId) === current) saving.delete(entryId);
  }
}
