"use client";

import { DAY_RULES } from "@hackos/shared/judging-day";
import { LONG_WAIT_MINUTES } from "@hackos/shared/queue-draw";
import { DownloadSimpleIcon } from "@phosphor-icons/react/dist/csr/DownloadSimple";
import { type Column, DataTable } from "@/components/common/data-table";
import { Disclosure } from "@/components/common/disclosure-button";
import { FigureList } from "@/components/common/figure-list";
import { Button } from "@/components/ui/button";
import { exportCsv } from "@/lib/csv";
import { type Translate, useLocale } from "@/lib/i18n";
import { type PlanQueueView, type PlanView, servingRooms } from "./plan-model";
import { PlanNumber } from "./plan-number";
import { shortNumber } from "./plan-text";
import type { SimulatedPlan } from "./use-simulated-days";

const MAX_SEED = 999_999;

/** Teams a room judges in the time there is. */
const teamsPerRoom = (queue: PlanQueueView, minutes: number) =>
  Math.floor(minutes / (queue.presentationMinutes + queue.preparationMinutes));

export function planCsv(
  view: PlanView,
  simulated: SimulatedPlan | null,
  time: (minutes: number) => string,
  t: Translate,
): string[][] {
  const at = (minutes: number | null | undefined) =>
    minutes === null || minutes === undefined ? "" : time(minutes);
  const header = [
    t("judgingPlanQueueLabel"),
    t("judgingPlanTrial"),
    t("judgingPlanTeamsLabel"),
    t("judgingPlanRoomsLabel"),
    t("judgingPlanNeededLabel"),
    t("judgingPlanDoorLabel"),
    t("judgingPlanPresentationLabel"),
    t("judgingPlanPreparationLabel"),
    t("judgingPlanEndLabel"),
    t("judgingPlanAverageEnd"),
    t("judgingPlanWorstEnd"),
  ];
  const rows = view.queues.map((queue) => {
    const planned = view.plan.queues.get(queue.id);
    const days = simulated?.summary.queues.find((own) => own.id === queue.id);
    return [
      queue.name,
      t(queue.trial ? "yesLabel" : "noLabel"),
      String(queue.teams),
      queue.rooms.map((room) => room.name).join(", "),
      String(planned?.roomsNeeded ?? ""),
      String(queue.doorPlaces),
      String(queue.presentationMinutes),
      String(queue.preparationMinutes),
      at(planned?.finishesIn),
      at(days?.averageFinish),
      at(days?.worstFinish),
    ];
  });
  return [header, ...rows];
}

export function PlanTechnical({
  view,
  simulated,
  handoffMinutes,
  seed,
  time,
  onSeed,
}: {
  view: PlanView;
  /** Null until the plan on screen is simulated. */
  simulated: SimulatedPlan | null;
  handoffMinutes: number;
  seed: number;
  time: (minutes: number) => string;
  onSeed: (seed: number) => void;
}) {
  const { t, language } = useLocale();
  const number = (value: number) => shortNumber(value, language);
  const minutes = view.length === null ? null : Math.max(0, view.length - view.marginMinutes);
  const daysOf = (queue: PlanQueueView) =>
    simulated?.summary.queues.find((own) => own.id === queue.id);
  const figure = (
    id: string,
    header: string,
    width: string,
    value: (queue: PlanQueueView) => string | null,
  ): Column<PlanQueueView> => ({ id, header, width, align: "right", cell: value });
  const inMinutes = (value: number | undefined) =>
    value === undefined ? null : t("judgingMinutes", { minutes: number(value) });
  const columns: Column<PlanQueueView>[] = [
    {
      id: "queue",
      header: t("judgingPlanQueueLabel"),
      className: "type-row-title",
      cell: (queue) => queue.name,
    },
    figure("pace", t("judgingPlanPace"), "w-40", (queue) =>
      number(60 / (queue.presentationMinutes + queue.preparationMinutes)),
    ),
    ...(minutes === null
      ? []
      : [
          figure("each", t("judgingPlanEachRoom"), "w-40", (queue) =>
            String(teamsPerRoom(queue, minutes)),
          ),
          figure("needed", t("judgingPlanNeededLabel"), "w-36", (queue) =>
            String(view.plan.queues.get(queue.id)?.roomsNeeded ?? ""),
          ),
        ]),
    figure("idle", t("judgingPlanIdle"), "w-36", (queue) => inMinutes(daysOf(queue)?.idleMinutes)),
    figure("door", t("judgingPlanDoorWait"), "w-44", (queue) =>
      inMinutes(daysOf(queue)?.doorMinutes),
    ),
    figure("worst", t("judgingPlanWorstEnd"), "w-32", (queue) => {
      const days = daysOf(queue);
      return days ? time(days.worstFinish) : null;
    }),
  ];
  const [soonest, latest] = DAY_RULES.walkMinutes;
  const [shortest, longest] = DAY_RULES.talk.map((share) => Math.round(share * 100));
  const assumptions = [
    t("judgingPlanRuleWalk", { from: soonest, to: latest, late: DAY_RULES.lateMinutes }),
    t("judgingPlanRuleTalk", { from: shortest ?? 0, to: longest ?? 0 }),
    t("judgingPlanRuleMissing", { minutes: DAY_RULES.patienceMinutes }),
    t("judgingPlanRuleRest", { minutes: handoffMinutes }),
    t("judgingPlanRuleWait", { minutes: LONG_WAIT_MINUTES }),
    t("judgingPlanRuleDays", { count: DAY_RULES.days }),
  ];
  return (
    <Disclosure label={t("judgingPlanTechnical")}>
      <div className="space-y-(--space-within-section)">
        {minutes !== null && (
          <p className="max-w-prose text-sm text-muted-foreground">
            {t("judgingPlanWhyRooms", { minutes: Math.round(minutes) })}
          </p>
        )}
        <DataTable
          label={t("judgingPlanTechnical")}
          columns={columns}
          data={view.queues.filter((queue) => servingRooms(queue).length > 0 || queue.teams > 0)}
          getRowId={(queue) => String(queue.id)}
          empty={{ title: t("judgingPlanEmpty"), art: "list" }}
        />
        {simulated && (
          <FigureList
            size="sm"
            divided
            className="max-w-md"
            items={simulated.teamsByQueues.map(([queues, teams]) => ({
              label: t("judgingPlanTeamsIn", { count: queues }),
              value: teams,
            }))}
          />
        )}
        <ul className="max-w-prose list-disc space-y-1 pl-5 text-sm text-muted-foreground">
          {assumptions.map((rule) => (
            <li key={rule}>{rule}</li>
          ))}
        </ul>
        <div className="flex flex-wrap items-end gap-3">
          <PlanNumber
            className="w-44"
            label={t("judgingPlanSeed")}
            value={seed}
            min={1}
            max={MAX_SEED}
            onChange={onSeed}
          />
          <Button
            variant="outline"
            onClick={() => exportCsv("judging-plan.csv", planCsv(view, simulated, time, t))}
          >
            <DownloadSimpleIcon aria-hidden="true" />
            {t("judgingPlanCsv")}
          </Button>
        </div>
      </div>
    </Disclosure>
  );
}
