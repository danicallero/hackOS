"use client";

import type { DayInput } from "@hackos/shared/judging-day";
import { PlainButton } from "@/components/common/plain-button";
import { SkeletonInline } from "@/components/common/skeletons";
import { useLocale } from "@/lib/i18n";
import { cn } from "@/lib/utils";
import { PlanBar, planScale } from "./plan-bar";
import {
  fewestPossible,
  type PlanQueueView,
  type PlanView,
  servingRooms,
  withRoomCount,
} from "./plan-model";
import { useOutlook } from "./use-outlook";

const ROW = "grid w-full grid-cols-[3.5rem_minmax(0,1fr)_3.5rem] items-center gap-3";

/** The heading of the column, for whoever hears the button alone. */
const Heard = ({ children }: { children: string }) => <span className="sr-only">{children} </span>;

/** H39: the same queue with fewer and with more rooms. Pressing one chooses it. */
export function PlanCompare({
  queue,
  view,
  days,
  time,
  onChoose,
}: {
  queue: PlanQueueView;
  view: PlanView;
  days: DayInput;
  time: (minutes: number) => string;
  onChoose: (count: number) => void;
}) {
  const { t } = useLocale();
  const now = servingRooms(queue).length;
  const { length, plan } = view;
  const needed = plan.queues.get(queue.id)?.roomsNeeded ?? now;
  const from = Math.max(1, fewestPossible(queue), Math.min(now, needed) - 1);
  const to = Math.max(now, needed) + 2;
  const counts = Array.from({ length: to - from + 1 }, (_, index) => from + index);
  const { status, plans } = useOutlook(counts.map((count) => withRoomCount(days, queue, count)));
  const played = plans.flatMap((plan) => plan.queues.filter((own) => own.id === queue.id));
  const options = counts.map((count) => ({
    count,
    end: played.find((own) => own.rooms === count)?.usualEnd,
  }));
  const scale = planScale(
    length,
    options.map(({ end }) => end ?? 0),
  );
  return (
    <div>
      <div className={cn(ROW, "border-b pb-2 type-meta")} aria-hidden="true">
        <span>{t("judgingPlanRoomsLabel")}</span>
        <span />
        <span className="text-right">{t("judgingPlanEndLabel")}</span>
      </div>
      <ul aria-label={t("judgingPlanCompareRooms")}>
        {options.map(({ count, end }) => {
          const late = length !== null && end !== undefined && end > length;
          return (
            <li key={count} className="border-b">
              <PlainButton
                type="button"
                aria-pressed={count === now}
                className={cn(
                  ROW,
                  "py-1 text-left text-sm tabular-nums hover:bg-muted",
                  count === now && "bg-muted font-semibold",
                )}
                onClick={() => onChoose(count)}
              >
                <span className="pl-2">
                  <Heard>{t("judgingPlanRoomsLabel")}</Heard>
                  {count}
                </span>
                <PlanBar finish={end ?? null} scale={scale} />
                <span className={cn("pr-1 text-right", late && "text-destructive")}>
                  <Heard>{t("judgingPlanEndLabel")}</Heard>
                  {end !== undefined && time(end)}
                  {end === undefined && status === "working" && <SkeletonInline className="w-10" />}
                </span>
              </PlainButton>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
