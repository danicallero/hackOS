"use client";

import { CAPABILITIES } from "@hackos/shared/capabilities";
import { EVENTS, REALTIME_SCOPES } from "@hackos/shared/events";
import { useParams } from "next/navigation";
import { AccessDenied } from "@/components/common/access-denied";
import { BackLink } from "@/components/common/back-link";
import { ContextualError } from "@/components/common/contextual-error";
import { PageHeader } from "@/components/common/page-header";
import { PageLayout } from "@/components/common/page-layout";
import { PageState } from "@/components/common/page-state";
import {
  SkeletonChartPanel,
  SkeletonPageHeader,
  SkeletonRegion,
} from "@/components/common/skeletons";
import { StatusBadge } from "@/components/common/status-badge";
import { useLiveQuery } from "@/hooks/use-live-query";
import { ApiError } from "@/lib/api";
import { apiErrorText } from "@/lib/api-error-text";
import { useLocale } from "@/lib/i18n";
import { type LogisticsStats, logisticsApi } from "@/lib/logistics";
import { useCan } from "@/lib/session";
import {
  ActivityStatisticsDetail,
  type ActivityStatisticsKind,
  findActivityStatistics,
} from "../../activity-statistics-detail";

const LOGISTICS_EVENTS = [
  EVENTS.LOGISTICS_ACCREDITED,
  EVENTS.LOGISTICS_BADGE_ROTATED,
  EVENTS.LOGISTICS_PRESENCE_SCAN,
  EVENTS.LOGISTICS_ACTIVITY_SCAN,
  EVENTS.LOGISTICS_MEAL_SCAN_BATCH,
  EVENTS.LOGISTICS_WALLET_PASS_UPDATED,
];
const MEAL_PLAN_EVENTS = [EVENTS.LOGISTICS_MEAL_PLAN_UPDATED];
const KINDS: ActivityStatisticsKind[] = ["meals", "activities"];

/** H27: one meal's or activity's live figures, opened from the During tables. */
export default function ActivityStatisticsPage() {
  const { t } = useLocale();
  const params = useParams<{ kind: string; id: string }>();
  const kind = KINDS.find((value) => value === params.kind);
  const id = Number(params.id);
  const canStats = useCan(CAPABILITIES.LOGISTICS_STATS);
  const valid = kind !== undefined && Number.isInteger(id) && id > 0;
  const stats = useLiveQuery<LogisticsStats>(
    logisticsApi.stats,
    REALTIME_SCOPES.LOGISTICS,
    LOGISTICS_EVENTS,
    { enabled: canStats && valid, resourceKey: ["logistics", "stats"] },
  );
  const mealPlans = useLiveQuery(
    logisticsApi.mealPlans,
    REALTIME_SCOPES.LOGISTICS,
    MEAL_PLAN_EVENTS,
    { enabled: canStats && kind === "meals", resourceKey: ["logistics", "meal-plans"] },
  );

  const back = { href: "/logistics/stats?tab=during", label: t("logisticsStats") };
  if (!canStats) return <AccessDenied ask={t("logisticsStatsDeniedDesc")} />;
  if (!valid)
    return (
      <PageState
        art="lost"
        title={t("pageNotFound")}
        description={t("pageNotFoundDescription")}
        back={back}
      />
    );

  const found = stats.data ? findActivityStatistics(stats.data, kind, id) : null;
  if (found && !found.meal && !found.activity)
    return (
      <PageState
        art="lost"
        title={t("pageNotFound")}
        description={t("pageNotFoundDescription")}
        back={back}
      />
    );

  if (!stats.data && !stats.error)
    return (
      <PageLayout width="workspace">
        <SkeletonRegion className="space-y-(--page-section-gap)">
          <SkeletonPageHeader context />
          <div className="grid gap-x-(--page-section-gap) gap-y-(--page-section-gap) lg:grid-cols-2">
            <SkeletonChartPanel />
            <SkeletonChartPanel />
          </div>
        </SkeletonRegion>
      </PageLayout>
    );

  const row = found?.meal ?? found?.activity;
  const transient =
    !(stats.error instanceof ApiError) || stats.error.status >= 500 || stats.error.status === 429;
  return (
    <PageLayout width="workspace">
      <PageHeader
        context={<BackLink href={back.href} label={back.label} />}
        title={row?.name ?? t("columnActivity")}
        titleState={
          stats.data && (
            <StatusBadge tone={stats.error ? "danger" : stats.connected ? "success" : "warning"}>
              {t(
                stats.error
                  ? "dataFreshnessIncomplete"
                  : stats.connected
                    ? "dataFreshnessActual"
                    : "dataFreshnessProvisional",
              )}
            </StatusBadge>
          )
        }
      />
      {stats.data && found ? (
        <ActivityStatisticsDetail
          stats={stats.data}
          meal={found.meal}
          activity={found.activity}
          mealPlan={(mealPlans.data?.meals ?? []).find((plan) => plan.activityId === id)}
        />
      ) : (
        <ContextualError
          message={apiErrorText(stats.error, t, t("couldNotLoadStatistics"))}
          onRetry={transient ? () => stats.refetch("retry") : undefined}
        />
      )}
    </PageLayout>
  );
}
