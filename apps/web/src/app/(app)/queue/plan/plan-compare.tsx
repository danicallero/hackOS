"use client";

import { type PlanQueue, planQueue, turnWaits } from "@hackos/shared/judging-plan";
import { PlainButton } from "@/components/common/plain-button";
import { formatDurationMinutes } from "@/lib/datetime";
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

const ROW = "grid w-full grid-cols-[3.5rem_minmax(0,1fr)_4.5rem_3.5rem] items-center gap-3";

/** The heading of the column, for whoever hears the button alone. */
const Heard = ({ children }: { children: string }) => <span className="sr-only">{children} </span>;

/** H39: the same queue with fewer and with more rooms. Pressing one chooses it. */
export function PlanCompare({
  queue,
  view,
  time,
  onChoose,
}: {
  queue: PlanQueueView;
  view: PlanView;
  time: (minutes: number) => string;
  onChoose: (count: number) => void;
}) {
  const { t } = useLocale();
  const now = servingRooms(queue).length;
  const { length, marginMinutes, plan } = view;
  const needed = plan.queues.get(queue.id)?.roomsNeeded ?? now;
  const from = Math.max(1, fewestPossible(queue), Math.min(now, needed) - 1);
  const to = Math.max(now, needed) + 2;
  const limit = length === null ? null : length - marginMinutes;
  const options = Array.from({ length: to - from + 1 }, (_, index) => {
    const count = from + index;
    const input: PlanQueue = withRoomCount(queue, count);
    return { count, waits: turnWaits(input), ...planQueue(input, limit) };
  });
  const scale = planScale(
    length,
    options.map((option) => option.finishesIn ?? 0),
  );
  return (
    <div>
      <div className={cn(ROW, "border-b pb-2 type-meta")} aria-hidden="true">
        <span>{t("judgingPlanRoomsLabel")}</span>
        <span />
        <span className="text-right">{t("judgingPlanWait")}</span>
        <span className="text-right">{t("judgingPlanEndLabel")}</span>
      </div>
      <ul aria-label={t("judgingPlanCompareRooms")}>
        {options.map(({ count, finishesIn, fits, waits }) => {
          const wait = waits ? formatDurationMinutes(Math.round(waits.average), t) : "";
          const end = finishesIn === null ? "" : time(finishesIn);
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
                <PlanBar finish={finishesIn} scale={scale} />
                <span className="text-right">
                  <Heard>{t("judgingPlanWait")}</Heard>
                  {wait}
                </span>
                <span className={cn("pr-1 text-right", fits === false && "text-warning")}>
                  <Heard>{t("judgingPlanEndLabel")}</Heard>
                  {end}
                </span>
              </PlainButton>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
