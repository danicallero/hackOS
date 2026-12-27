// H36, #1014

import {
  type ReviewEdits,
  reconcileReviewEdits,
  reviewDraftKey,
  reviewPatch,
  settleReviewDraft,
} from "@/lib/review-draft";
import type { JudgingApi } from "./judging-source";

/**
 * Saves edits whose form is no longer open. False when the evaluation changed meanwhile: then
 * nothing is saved unless `overwrite` is the judge's own choice.
 */
export async function saveReviewEdits(
  api: Pick<JudgingApi, "getReview" | "saveReview">,
  entryId: number,
  pending: ReviewEdits,
  { overwrite = false }: { overwrite?: boolean } = {},
): Promise<boolean> {
  const key = reviewDraftKey(entryId);
  const { edits, conflict } = reconcileReviewEdits(pending, await api.getReview(entryId));
  if (conflict && !overwrite) return false;
  if (edits.size > 0) await api.saveReview(entryId, reviewPatch(edits));
  if (key !== null) settleReviewDraft(key, pending);
  return true;
}
