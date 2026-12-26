"use client";

import { intlLocales, joinNames } from "@hackos/shared/intl";
import type { JudgingGuess } from "@hackos/shared/judging-guess";
import type { Language } from "@hackos/shared/locale";
import { formatDurationMinutes, formatEventDate } from "@/lib/datetime";
import { type Translate, useLocale } from "@/lib/i18n";
import type { PlanQueueView, PlanView } from "./plan-model";

/** A time of day, or how long it takes while the event has no judging hours. */
export function usePlanTime(origin: string | null) {
  const { t, language } = useLocale();
  return (minutes: number) =>
    origin === null
      ? formatDurationMinutes(Math.round(minutes), t)
      : formatEventDate(
          new Date(new Date(origin).getTime() + Math.round(minutes) * 60_000).toISOString(),
          language,
          "clock",
        );
}

export const shortNumber = (value: number, language: Language) =>
  value.toLocaleString(intlLocales(language), { maximumFractionDigits: 1 });

export type PlanTone = "success" | "warning" | "danger" | "neutral";

/** The answer of the plan, in one sentence, and what it would take when it does not fit. */
export function planAnswer(
  view: PlanView,
  t: Translate,
  time: (minutes: number) => string,
): { tone: PlanTone; text: string } {
  const { plan, length } = view;
  if (view.queues.every((queue) => queue.teams === 0))
    return { tone: "neutral", text: t("judgingPlanNobody") };
  const needed =
    plan.roomsNeeded === null
      ? ""
      : plan.roomsNeeded <= plan.rooms
        ? ` ${t("judgingPlanShareBetter")}`
        : ` ${t("judgingPlanNeeds", { count: plan.roomsNeeded })}`;
  const withoutRoom = view.queues.filter(
    (queue) => queue.teams > 0 && plan.queues.get(queue.id)?.finishesIn === null,
  );
  if (plan.finishesIn === null) {
    const [first] = withoutRoom;
    const text =
      withoutRoom.length === 1 && first
        ? t("judgingPlanQueueWithoutRoom", { queue: first.name })
        : t("judgingPlanQueuesWithoutRoom", { count: withoutRoom.length });
    return { tone: "danger", text: text + needed };
  }
  const end = { count: plan.rooms, time: time(plan.finishesIn) };
  if (length === null)
    return {
      tone: "neutral",
      text: t(view.origin === null ? "judgingPlanLasts" : "judgingPlanEnds", end),
    };
  const spare = Math.round(length - plan.finishesIn);
  const gap = formatDurationMinutes(Math.abs(spare), t);
  if (spare < 0)
    return {
      tone: "danger",
      text:
        t("judgingPlanLate", { ...end, gap }) +
        (plan.roomsNeeded === null ? ` ${t("judgingPlanNeverFits")}` : needed),
    };
  if (spare === 0) return { tone: "warning", text: t("judgingPlanJust", end) + needed };
  if (spare < view.marginMinutes)
    return { tone: "warning", text: t("judgingPlanTight", { ...end, gap }) + needed };
  return { tone: "success", text: t("judgingPlanFits", { ...end, gap }) };
}

export function queueTimes(queue: PlanQueueView, t: Translate, language: Language) {
  return t("judgingPlanTurn", {
    presentation: shortNumber(queue.presentationMinutes, language),
    preparation: shortNumber(queue.preparationMinutes, language),
  });
}

/** Where the guess comes from, and how far apart the years were. */
export function guessHint({ years, projects }: JudgingGuess, t: Translate, language: Language) {
  if (projects.range === null) return t("judgingPlanGuessOneYear", { year: String(years[0]) });
  return t("judgingPlanGuess", {
    years: joinNames(language, years.map(String)),
    low: projects.range[0],
    high: projects.range[1],
  });
}
