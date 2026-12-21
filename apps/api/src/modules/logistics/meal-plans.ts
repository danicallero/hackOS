import { exportRsvpCsv, rsvpSummaries } from "../rsvps/summary.js";

/**
 * #933: per-person CSV carries dietary data, hence its own `meal-plans:export` capability;
 * aggregates stay under `logistics:stats`.
 */

export interface MealPlanSummary {
  activityId: number;
  name: string;
  nameI18n: Record<string, string>;
  startsAt: string;
  attending: number;
  notAttending: number;
  unsure: number;
  unanswered: number;
  intolerances: Array<{ id: number; label: Record<string, string>; n: number }>;
  withNotes: number;
}

export async function mealPlanSummaries(
  actorId: number,
  activityId?: number,
): Promise<MealPlanSummary[]> {
  const summaries = await rsvpSummaries(actorId, { activityId, mealsOnly: true });
  return summaries.map((s) => ({
    activityId: s.activityId,
    name: s.name,
    nameI18n: s.nameI18n,
    startsAt: s.startsAt,
    attending: s.attending,
    notAttending: s.notAttending,
    unsure: s.unsure,
    unanswered: s.unanswered,
    intolerances: s.intolerances,
    withNotes: s.withNotes,
  }));
}

export function exportMealPlanCsv(
  actorId: number,
  activityId: number,
  language: string,
): Promise<string> {
  return exportRsvpCsv(actorId, activityId, language, { mealsOnly: true });
}
