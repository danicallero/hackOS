"use client";

import { intlLocales } from "@hackos/shared/intl";
import type { Language } from "@hackos/shared/locale";
import { formatDurationMinutes, formatEventDate } from "@/lib/datetime";
import { type Translate, useLocale } from "@/lib/i18n";
import { lacksRooms, type PlanView } from "./plan-model";
import type { PlanOutlook } from "./use-outlook";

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

/** When the plan usually ends and when on a bad day, and what it would take if that is late. */
export function planAnswer(
  view: PlanView,
  { status, plans: [outlook] }: PlanOutlook,
  t: Translate,
  time: (minutes: number) => string,
): { tone: PlanTone; text: string } {
  const { plan, length } = view;
  const count = plan.rooms;
  if (view.queues.every((queue) => queue.teams === 0))
    return { tone: "neutral", text: t("judgingPlanNobody") };
  const needed =
    plan.roomsNeeded === null
      ? t("judgingPlanNeverFits")
      : plan.roomsNeeded > count
        ? t("judgingPlanNeeds", { count: plan.roomsNeeded })
        : t("judgingPlanShareBetter");
  const withoutRoom = view.queues.filter(
    (queue) => queue.teams > 0 && plan.queues.get(queue.id)?.finishesIn === null,
  );
  const [first] = withoutRoom;
  if (first) {
    const text =
      withoutRoom.length === 1
        ? t("judgingPlanQueueWithoutRoom", { queue: first.name })
        : t("judgingPlanQueuesWithoutRoom", { count: withoutRoom.length });
    return { tone: "danger", text: length === null ? text : `${text} ${needed}` };
  }
  if (status === "failed") return { tone: "danger", text: t("judgingPlanSimulationFailed") };
  if (status === "working" || !outlook)
    return { tone: "neutral", text: t("judgingPlanWorking", { count }) };
  const { usualEnd, badEnd } = outlook;
  const text = t(view.origin === null ? "judgingPlanLasts" : "judgingPlanEnds", {
    count,
    usual: time(usualEnd),
    bad: time(badEnd),
  });
  if (length === null) return { tone: "neutral", text };
  if (badEnd <= length) return { tone: "success", text };
  // A room more only helps when the plan lacks one: a queue may have all the rooms it can use.
  const help = lacksRooms(view) ? ` ${needed}` : "";
  return usualEnd > length
    ? { tone: "danger", text: `${text} ${t("judgingPlanTooLate")}${help}` }
    : { tone: "warning", text: `${text} ${t("judgingPlanMayBeLate")}${help}` };
}
