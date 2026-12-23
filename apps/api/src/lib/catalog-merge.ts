import { ERROR_REASONS } from "@hackos/shared/error-reasons";
import { z } from "zod";
import { BadRequestError, NotFoundError } from "../runtime/errors.js";

const mergeId = z.number().int().positive();
export const mergeSourceIds = z.array(mergeId).min(1).max(500);
export const mergeBody = z.object({ sourceIds: mergeSourceIds });

export function assertMergeTarget(sourceIds: readonly number[], targetId: number): void {
  if (sourceIds.includes(targetId)) {
    throw new BadRequestError("The value that stays cannot be one of the values being merged", {
      code: ERROR_REASONS.LIBRARY_MERGE_TARGET_SELECTED,
    });
  }
}

/** H53: `rows` are the locked catalog rows; a merge with any of them gone changes nothing. */
export function resolveMerge<T extends { id: number }>(
  rows: readonly T[],
  sourceIds: readonly number[],
  targetId: number,
): { target: T; sources: T[] } {
  const byId = new Map(rows.map((row) => [row.id, row]));
  const wanted = [...new Set(sourceIds)];
  const target = byId.get(targetId);
  const sources = wanted.flatMap((id) => byId.get(id) ?? []);
  if (!target || sources.length !== wanted.length) {
    throw new NotFoundError("One of the values to merge no longer exists", {
      code: ERROR_REASONS.LIBRARY_VALUE_NOT_FOUND,
      missingIds: [targetId, ...wanted].filter((id) => !byId.has(id)),
    });
  }
  return { target, sources };
}
