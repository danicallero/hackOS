import { isDeepStrictEqual } from "node:util";
import type { I18nText, Question } from "@hackos/shared/questions";
import type { UpdateChallengeBody } from "./schemas.js";

/** An edit as applied to the row; unlike the PATCH body it can clear a title or panel. */
export type ChallengePatch = Omit<UpdateChallengeBody, "titleI18n" | "judgingPanelCriteria"> & {
  titleI18n?: I18nText | null | undefined;
  judgingPanelCriteria?: Question[] | null | undefined;
};

type Row = Record<string, unknown>;

/**
 * H74: the content of `snapshot` that differs from `current`. Unchanged fields
 * are left out, so owner and panel-lock rules only apply to what really moves.
 */
export function restorePatch(
  snapshot: Row,
  current: Row,
  defaults: { maxInWaitingArea: number },
): ChallengePatch {
  const patch: Row = {};
  const differs = (column: string) => !isDeepStrictEqual(snapshot[column], current[column]);

  for (const [column, field] of [
    ["title", "titleI18n"],
    ["description", "descriptionI18n"],
    ["criteria", "criteriaI18n"],
  ] as const) {
    if (!differs(column) && !differs(`${column}_i18n`)) continue;
    patch[column] = snapshot[column];
    patch[field] = snapshot[`${column}_i18n`];
  }
  if (differs("prizes")) patch.prizes = snapshot.prizes;
  // Snapshots taken before the column existed say nothing about the note.
  if (snapshot.observations !== undefined && differs("observations"))
    patch.observations = snapshot.observations;
  if (differs("judging_panel_criteria"))
    patch.judgingPanelCriteria = snapshot.judging_panel_criteria;
  if (differs("target_seconds_per_team")) patch.targetSeconds = snapshot.target_seconds_per_team;
  const cap = snapshot.max_in_waiting_area ?? defaults.maxInWaitingArea;
  if (cap !== current.max_in_waiting_area) patch.maxInWaitingArea = cap;
  return patch as ChallengePatch;
}
