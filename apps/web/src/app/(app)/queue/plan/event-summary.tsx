"use client";

import type { JudgingPlannerData } from "@hackos/shared/judging-plan";
import { StatusBadge } from "@/components/common/status-badge";
import { eventMoment } from "@/lib/datetime";
import { type Translate, useLocale } from "@/lib/i18n";
import type { QueueGroup } from "@/lib/queue";
import { JudgingProgress } from "../queues-panel";
import type { PlanView } from "./plan-model";
import { planAnswer, usePlanTime } from "./plan-text";
import type { PlanOutlook } from "./use-outlook";

function hoursText(
  data: JudgingPlannerData,
  t: Translate,
  { day, clock }: ReturnType<typeof eventMoment>,
) {
  const { startsAt, endsAt, started } = data;
  if (!endsAt) return null;
  if (started || !startsAt) return t("judgingPlanUntilEnd", { end: clock(endsAt) });
  const sameDay = day(startsAt) === day(endsAt);
  return t("judgingPlanHours", {
    day: day(startsAt),
    start: clock(startsAt),
    end: sameDay ? clock(endsAt) : `${clock(endsAt)} (${day(endsAt)})`,
  });
}

/** H29, H39: how the judging goes, before the queues one by one. */
export function EventSummary({
  data,
  groups,
  view,
  outlook,
  planning,
  offersRooms,
  action,
}: {
  data: JudgingPlannerData;
  groups: QueueGroup[];
  view: PlanView;
  outlook: PlanOutlook;
  /** The fields of the plan already show the projects and the hours. */
  planning: boolean;
  /** `action` gives the rooms that are missing. */
  offersRooms: boolean;
  action?: React.ReactNode;
}) {
  const { t, language } = useLocale();
  const { title, state } = planAnswer(view, outlook, t, usePlanTime(view.origin), !offersRooms);
  const judged = groups.some((group) => group.totalTeams > 0) && data.started;
  const spare = view.spareRooms.length;
  const facts = [
    !planning && !data.started && t("judgingPlanProjectCount", { count: view.projects }),
    t("judgingPlanRooms", { count: view.plan.rooms }),
    spare > 0 && t("judgingPlanSpareRooms", { count: spare }),
    !planning && hoursText(data, t, eventMoment(language)),
  ].filter(Boolean);
  return (
    <div className="flex items-start justify-between gap-4 max-sm:flex-col">
      <div className="min-w-0 space-y-1 max-sm:w-full">
        {judged && <JudgingProgress groups={groups} />}
        <div
          role="status"
          aria-busy={outlook.status === "working"}
          data-plan-answer={outlook.status}
          className={judged ? "flex flex-wrap items-baseline gap-x-3 gap-y-1" : "space-y-1"}
        >
          <p className={judged ? "type-row-title" : "type-figure text-balance"}>{title}</p>
          {state &&
            (state.tone === "warning" || state.tone === "danger" ? (
              <StatusBadge tone={state.tone}>{state.text}</StatusBadge>
            ) : (
              <span className="text-sm">{state.text}</span>
            ))}
        </div>
        <p className="type-meta">{facts.join(", ")}</p>
      </div>
      {action}
    </div>
  );
}
