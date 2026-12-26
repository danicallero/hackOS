"use client";

import { turnWaits } from "@hackos/shared/judging-plan";
import { MinusIcon } from "@phosphor-icons/react/dist/csr/Minus";
import { PlusIcon } from "@phosphor-icons/react/dist/csr/Plus";
import { PlainButton } from "@/components/common/plain-button";
import { Button } from "@/components/ui/button";
import { IconButton } from "@/components/ui/icon-button";
import { formatDurationMinutes } from "@/lib/datetime";
import { useLocale } from "@/lib/i18n";
import { cn } from "@/lib/utils";
import { PlanBar, PlanHours, planScale } from "./plan-bar";
import {
  fewestPossible,
  type PlanQueueView,
  type PlanView,
  planInput,
  servingRooms,
} from "./plan-model";
import { PlanNumber } from "./plan-number";
import { TrialMark } from "./trial-mark";

/**
 * H29, H39: one row per queue. The teams and the rooms are changed where they are read, because
 * trying numbers is what the page is for; the rest of a queue is in its panel.
 */

const ROW =
  "grid grid-cols-2 items-center gap-x-4 gap-y-2 md:grid-cols-[minmax(10rem,1.2fr)_5rem_7.5rem_minmax(12rem,2fr)_6rem_4rem_auto]";

function RoomCount({ queue, onCount }: { queue: PlanQueueView; onCount: (count: number) => void }) {
  const { t } = useLocale();
  const count = servingRooms(queue).length;
  return (
    <div className="space-y-2">
      <span aria-hidden="true" className="block type-label md:hidden">
        {t("judgingPlanRoomsLabel")}
      </span>
      <div className="flex h-control items-center justify-between">
        <IconButton
          variant="outline"
          size="icon-xs"
          label={t("judgingPlanFewerRooms", { queue: queue.name })}
          disabled={count <= fewestPossible(queue)}
          onClick={() => onCount(count - 1)}
        >
          <MinusIcon aria-hidden="true" />
        </IconButton>
        <span className="min-w-8 text-center type-row-title tabular-nums">
          <span aria-hidden="true">{count}</span>
          <span className="sr-only">{t("judgingPlanRooms", { count })}</span>
        </span>
        <IconButton
          variant="outline"
          size="icon-xs"
          label={t("judgingPlanMoreRooms", { queue: queue.name })}
          onClick={() => onCount(count + 1)}
        >
          <PlusIcon aria-hidden="true" />
        </IconButton>
      </div>
    </div>
  );
}

/** On phones the columns have no heading, so each value says what it is. */
function Fact({
  label,
  warning,
  children,
}: {
  label: string;
  warning?: boolean;
  children: React.ReactNode;
}) {
  return (
    <span className="text-sm tabular-nums md:text-right">
      <span className="text-muted-foreground md:sr-only">{label} </span>
      <span className={cn(warning && "text-warning")}>{children}</span>
    </span>
  );
}

export function PlanList({
  view,
  worst,
  typed,
  teamsFixed,
  time,
  onOpen,
  onTeams,
  onRooms,
}: {
  view: PlanView;
  /** After a simulation, the worst end of each queue. */
  worst: Map<number, number> | null;
  /** Queues whose teams were typed one by one, not scaled with the projects. */
  typed: ReadonlySet<number>;
  /** The judging has started: the teams left are the ones there are. */
  teamsFixed: boolean;
  time: (minutes: number) => string;
  onOpen: (queueId: number) => void;
  onTeams: (queueId: number, teams: number) => void;
  onRooms: (queue: PlanQueueView, count: number) => void;
}) {
  const { t } = useLocale();
  // Until it is renamed, a trial room says so in its own name.
  const trialPrefix = t("judgingPlanRoomName", { number: "" }).trim();
  const plannedOf = (queue: PlanQueueView) => view.plan.queues.get(queue.id);
  const scale = planScale(view.length, [
    ...view.queues.map((queue) => plannedOf(queue)?.finishesIn ?? 0),
    ...(worst?.values() ?? []),
  ]);
  return (
    <div>
      <div className={cn(ROW, "border-b pb-2 type-meta max-md:hidden")} aria-hidden="true">
        <span>{t("judgingPlanQueueLabel")}</span>
        <span className="text-right">{t("judgingPlanTeamsLabel")}</span>
        <span className="text-center">{t("judgingPlanRoomsLabel")}</span>
        <PlanHours
          scale={scale}
          origin={view.origin}
          time={time}
          end={view.length === null ? "" : t("judgingPlanEndMark", { time: time(view.length) })}
        />
        <span className="text-right">{t("judgingPlanWait")}</span>
        <span className="text-right">{t("judgingPlanEndLabel")}</span>
        <span className="invisible h-0">
          <Button variant="link" size="xs" tabIndex={-1}>
            {t("judgingPlanAdjust")}
          </Button>
        </span>
      </div>
      <ul aria-label={t("judgingPlanQueues")}>
        {view.queues.map((queue) => {
          const planned = plannedOf(queue);
          const finish = planned?.finishesIn ?? null;
          const missing = Math.max(0, (planned?.roomsNeeded ?? 0) - servingRooms(queue).length);
          const waits = turnWaits(planInput(queue));
          return (
            <li key={queue.id} data-plan-queue={queue.id} className={cn(ROW, "border-b py-3")}>
              <div className="min-w-0 max-md:order-first">
                <PlainButton
                  type="button"
                  className="flex max-w-full items-center gap-2 text-left type-row-title hover:underline"
                  onClick={() => onOpen(queue.id)}
                >
                  <span className="truncate">{queue.name}</span>
                  {queue.trial && <TrialMark />}
                </PlainButton>
                <span className="block type-meta">
                  {queue.rooms
                    .map(({ name, trial }) =>
                      trial && !name.startsWith(trialPrefix)
                        ? t("judgingPlanTrialRoom", { room: name })
                        : name,
                    )
                    .join(", ") || t("judgingPlanNoRoomYet")}
                </span>
                {missing > 0 && (
                  <span className="block type-meta text-warning">
                    {finish !== null && view.length !== null && finish <= view.length
                      ? t("judgingPlanTightQueue", { count: planned?.roomsNeeded ?? 0 })
                      : t("judgingPlanMissingRooms", { count: missing })}
                  </span>
                )}
                {typed.has(queue.id) && queue.real.teams !== undefined && (
                  <span className="block type-meta">
                    {t("judgingPlanInTheEvent", {
                      value: t("judgingPlanTeams", { count: queue.real.teams }),
                    })}
                  </span>
                )}
              </div>
              <PlanNumber
                bare
                label={t("judgingPlanTeamsLabel")}
                name={t("judgingPlanTeamsOf", { queue: queue.name })}
                value={queue.teams}
                max={2000}
                disabled={teamsFixed && !queue.trial}
                onChange={(teams) => onTeams(queue.id, teams)}
              />
              <RoomCount queue={queue} onCount={(count) => onRooms(queue, count)} />
              <div className="max-md:col-span-2">
                <PlanBar finish={finish} worst={worst?.get(queue.id)} scale={scale} />
              </div>
              <Fact label={t("judgingPlanWait")}>
                {waits && formatDurationMinutes(Math.round(waits.average), t)}
              </Fact>
              <Fact label={t("judgingPlanEndLabel")} warning={finish === null || missing > 0}>
                {finish === null ? t("judgingPlanNoRoomYet") : time(finish)}
              </Fact>
              <div className="self-start justify-self-end max-md:order-first md:self-center">
                <Button variant="link" size="xs" onClick={() => onOpen(queue.id)}>
                  <span aria-hidden="true">{t("judgingPlanAdjust")}</span>
                  <span className="sr-only">{t("judgingPlanAdjustOf", { queue: queue.name })}</span>
                </Button>
              </div>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
