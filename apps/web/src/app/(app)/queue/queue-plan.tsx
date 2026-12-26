"use client";

import { ROW_META } from "@/components/common/data-table";
import { formatDurationMinutes, formatEventDate } from "@/lib/datetime";
import { useLocale } from "@/lib/i18n";
import type { QueuePlan } from "@/lib/queue";
import { cn } from "@/lib/utils";

/**
 * H29, H39: when each queue ends if every presentation takes the configured time, or how long it
 * lasts while the event has no judging hours, and what more rooms would change.
 */
export function useQueuePlan(plan: QueuePlan | null) {
  const { t, language } = useLocale();
  if (!plan?.queues.length) return null;
  const scheduled = plan.queues.every((queue) => queue.finishesAt !== null);
  const planned = (queueGroupId: number) =>
    plan.queues.find((queue) => queue.queueGroupId === queueGroupId);
  return {
    label: t(scheduled ? "queueDrawEnd" : "queueDrawLength"),
    teams: (queueGroupId: number) => planned(queueGroupId)?.teams,
    /** Null without a room: nobody would judge it. */
    end(queueGroupId: number): string | null {
      const queue = planned(queueGroupId);
      if (!queue?.rooms) return null;
      return scheduled
        ? formatEventDate(queue.finishesAt, language, "clock")
        : formatDurationMinutes(queue.minutes, t);
    },
    /** The most urgent thing about its rooms, null when they are enough. */
    advice(queueGroupId: number): { text: string; warning: boolean } | null {
      const queue = planned(queueGroupId);
      if (!queue) return null;
      if (queue.rooms === 0)
        return {
          text: queue.freeRooms
            ? t("queuePlanNoRoomFree", { count: queue.freeRooms })
            : t("queuePlanNoRoom"),
          warning: true,
        };
      if (queue.endsLate)
        return {
          text: queue.roomsNeeded
            ? t("queuePlanLate", { count: queue.roomsNeeded })
            : t("queuePlanLateAnyway"),
          warning: true,
        };
      if (plan.last?.queueGroupId === queueGroupId)
        return { text: t("queuePlanLast", { count: plan.last.roomsToCatchUp }), warning: false };
      return null;
    },
  };
}

export function QueueAdvice({ advice }: { advice: { text: string; warning: boolean } | null }) {
  if (!advice) return null;
  return (
    <span
      {...ROW_META}
      className={cn(ROW_META.className, "w-full", advice.warning && "text-warning")}
    >
      {advice.text}
    </span>
  );
}
