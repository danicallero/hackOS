import { isDeepStrictEqual } from "node:util";
import type { I18nText, Question } from "@hackos/shared/questions";
import { DEFAULT_WAITING_CAPACITY } from "../queue/waiting-capacity.js";
import type { UpdateChallengeBody } from "./schemas.js";

/** Unlike the PATCH body, a restore can clear a title or panel. */
export type ChallengePatch = Omit<UpdateChallengeBody, "titleI18n" | "judgingPanelCriteria"> & {
  titleI18n?: I18nText | null | undefined;
  judgingPanelCriteria?: Question[] | null | undefined;
};

/** H46: the queue the challenge is judged in. */
export type ChallengeQueue = { id: number; name: string; shared: boolean };

type Row = Record<string, unknown>;

/**
 * H74: unchanged fields are left out, so owner and panel-lock rules only apply to what really
 * moves.
 */
export function restorePatch(snapshot: Row, current: Row): ChallengePatch {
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
  // Snapshots taken before the column existed say nothing about it.
  if (snapshot.scoring !== undefined && differs("scoring"))
    patch.scoring = snapshot.scoring as ChallengePatch["scoring"];
  if (differs("target_seconds_per_team")) patch.targetSeconds = snapshot.target_seconds_per_team;
  // H46: a shared queue's capacity also belongs to its other challenges.
  if (!(current.queue as ChallengeQueue | null)?.shared) {
    const capacity = snapshot.max_in_waiting_area ?? DEFAULT_WAITING_CAPACITY;
    if (capacity !== current.max_in_waiting_area) patch.maxInWaitingArea = capacity;
  }
  return patch as ChallengePatch;
}
