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

export interface PlanAnswer {
  /** When it ends, or what keeps it from ending. */
  title: string;
  /** Whether that is in time. */
  state?: { tone: "success" | "warning" | "danger"; text: string };
}

/** From a usual day to a bad one, as one time when both are the same. */
function endText(view: PlanView, usual: string, bad: string, t: Translate) {
  if (view.origin === null)
    return usual === bad
      ? t("judgingPlanLasts", { time: usual })
      : t("judgingPlanLastsBetween", { usual, bad });
  return usual === bad
    ? t("judgingPlanEnds", { time: usual })
    : t("judgingPlanEndsBetween", { usual, bad });
}

/** `needs` adds what it would take, unless a button beside it already offers it. */
export function planAnswer(
  view: PlanView,
  { status, plans: [outlook] }: PlanOutlook,
  t: Translate,
  time: (minutes: number) => string,
  needs: boolean,
): PlanAnswer {
  const { plan, length } = view;
  if (view.queues.every((queue) => queue.teams === 0) && !plan.finishesIn)
    return { title: t("judgingPlanNobody") };
  const needed =
    plan.roomsNeeded === null
      ? t("judgingPlanNeverFits")
      : plan.roomsNeeded > plan.rooms
        ? t("judgingPlanNeeds", { count: plan.roomsNeeded })
        : t("judgingPlanShareBetter");
  const withoutRoom = view.queues.filter(
    (queue) => queue.teams > 0 && plan.queues.get(queue.id)?.finishesIn === null,
  );
  const [first] = withoutRoom;
  if (first)
    return {
      title:
        withoutRoom.length === 1
          ? t("judgingPlanQueueWithoutRoom", { queue: first.name })
          : t("judgingPlanQueuesWithoutRoom", { count: withoutRoom.length }),
      state: needs && length !== null ? { tone: "danger", text: needed } : undefined,
    };
  if (status === "failed") return { title: t("judgingPlanSimulationFailed") };
  // While it works out a change, the last answer stays.
  if (!outlook) return { title: t("judgingPlanWorking") };
  const { usualEnd, badEnd } = outlook;
  const title = endText(view, time(usualEnd), time(badEnd), t);
  if (length === null) return { title };
  if (badEnd <= length) return { title, state: { tone: "success", text: t("judgingPlanInTime") } };
  const late = usualEnd > length;
  const verdict = t(late ? "judgingPlanTooLate" : "judgingPlanMayBeLate");
  return {
    title,
    state: {
      tone: late ? "danger" : "warning",
      // A room more only helps when the plan lacks one: a queue may have all the rooms it can use.
      text: needs && lacksRooms(view) ? `${verdict}. ${needed}` : verdict,
    },
  };
}
