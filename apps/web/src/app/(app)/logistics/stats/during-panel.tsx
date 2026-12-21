"use client";

import { useState } from "react";
import { ChartPanel } from "@/components/common/chart-panel";
import { type Column, DataTable } from "@/components/common/data-table";
import { KpiStrip } from "@/components/common/kpi-strip";
import { MobileLinkRow } from "@/components/common/mobile-row";
import { useLocale } from "@/lib/i18n";
import type { LogisticsStats, MealPlanSummary } from "@/lib/logistics";
import { ActivityStatisticsDetail } from "./activity-statistics-detail";
import { attendanceByRole, percent, type RoleAttendance } from "./attendance";
import { ChartCard, hasData, NoDataYet } from "./chart-card";
import { useEventChartRows } from "./event-charts";
import { Freshness } from "./freshness";
import { errorMessage, FRESHNESS_LABEL_KEYS, type FreshnessKind } from "./model";
import { StatsChart, type StatsChartType } from "./stats-chart";
import { TopicSections } from "./topic-sections";

interface LiveStatsState {
  data: LogisticsStats | null;
  error: unknown;
  loading: boolean;
  connected: boolean;
}

export function DuringPanel({
  stats,
  mealPlans = [],
}: {
  stats: LiveStatsState;
  /** #933: planned sponsor headcounts, keyed into the meal rows by activity. */
  mealPlans?: MealPlanSummary[];
}) {
  const { language, t } = useLocale();
  const data = stats.data;
  const planByMeal = new Map(mealPlans.map((plan) => [plan.activityId, plan]));
  const charts = useEventChartRows(data);
  const [hourlyChart, setHourlyChart] = useState<StatsChartType>("line");
  const [selectedActivity, setSelectedActivity] = useState<{ id: number; meal: boolean } | null>(
    null,
  );
  const freshness: FreshnessKind = stats.error
    ? "incomplete"
    : stats.connected
      ? "actual"
      : "provisional";
  const notLive = freshness === "actual" ? undefined : t(FRESHNESS_LABEL_KEYS[freshness]);
  const roles = attendanceByRole(data?.attendanceByRole ?? []);
  const expected = roles.reduce((sum, row) => sum + row.eligible, 0);
  const present = data?.currentlyPresent ?? 0;
  const share = (part: number, whole: number) => {
    const value = percent(part, whole);
    return value === null ? "" : `${value}%`;
  };
  // The API groups people without a role under its own key, not a role name.
  const roleName = (role: string) => (role === "Unassigned" ? t("roleUnassigned") : role);
  const roleColumns: Column<RoleAttendance>[] = [
    {
      id: "role",
      header: t("columnRole"),
      cell: (row) => roleName(row.role),
      sortValue: (row) => roleName(row.role),
    },
    {
      id: "expected",
      width: "w-28",
      header: t("columnExpected"),
      align: "right",
      cell: (row) => row.eligible,
      sortValue: (row) => row.eligible,
    },
    {
      id: "accredited",
      width: "w-28",
      header: t("accredited"),
      align: "right",
      cell: (row) => <Count value={row.accredited} of={share(row.accredited, row.eligible)} />,
      sortValue: (row) => row.accredited,
    },
    {
      id: "inside",
      width: "w-28",
      header: t("columnInside"),
      align: "right",
      cell: (row) => <Count value={row.inside} of={share(row.inside, row.accredited)} />,
      sortValue: (row) => row.inside,
    },
  ];
  const mealColumns: Column<LogisticsStats["meals"][number]>[] = [
    { id: "name", header: t("columnMeal"), cell: (row) => row.name, sortValue: (row) => row.name },
    {
      id: "people",
      width: "w-32",
      header: t("columnAte"),
      align: "right",
      cell: (row) => row.distinctPeople,
      sortValue: (row) => row.distinctPeople,
    },
    {
      id: "waiting",
      width: "w-32",
      header: t("columnInsideNotEaten"),
      align: "right",
      cell: (row) => Math.max(0, present - row.presentAttendees),
      sortValue: (row) => present - row.presentAttendees,
    },
    {
      id: "planned",
      width: "w-32",
      header: t("columnPlanned"),
      align: "right",
      cell: (row) => planByMeal.get(row.activityId)?.attending ?? "",
      sortValue: (row) => planByMeal.get(row.activityId)?.attending ?? -1,
    },
    {
      id: "repeat",
      width: "w-32",
      header: t("columnRepeats"),
      align: "right",
      cell: (row) => row.repeats,
      sortValue: (row) => row.repeats,
    },
  ];
  const activityColumns: Column<LogisticsStats["activities"][number]>[] = [
    {
      id: "name",
      header: t("columnActivity"),
      cell: (row) => row.name,
      sortValue: (row) => row.name,
    },
    {
      id: "scans",
      width: "w-32",
      header: t("columnScans"),
      align: "right",
      cell: (row) => row.scans,
      sortValue: (row) => row.scans,
    },
    {
      id: "attendees",
      width: "w-32",
      header: t("columnPeople"),
      align: "right",
      cell: (row) => row.attendees,
      sortValue: (row) => row.attendees,
    },
    {
      id: "inside",
      header: t("columnShareOfInside"),
      align: "right",
      cell: (row) => share(row.presentAttendees, present),
      sortValue: (row) => row.presentAttendees,
    },
  ];

  const error = stats.error
    ? { message: errorMessage(stats.error, t, t("couldNotLoadStatistics")) }
    : undefined;
  const challengeRows = data?.projects?.challenges ?? [];
  const challengeIds = challengeRows.map((row) => row.challengeId).sort((a, b) => a - b);
  const challenges = challengeRows.map((row) => ({
    colorIndex: challengeIds.indexOf(row.challengeId),
    label: row.titleI18n?.[language] || row.title,
    n: row.projects,
  }));
  const accredited = data?.accreditedCount ?? 0;
  const served = data?.meals.reduce((sum, meal) => sum + meal.served, 0);

  return (
    <div className="space-y-(--page-section-gap)">
      <KpiStrip
        label={t("phaseDuring")}
        items={[
          {
            id: "accredited",
            label: t("accredited"),
            value: data?.accreditedCount ?? null,
            href: "/logistics/presence?tab=people",
            context:
              notLive ??
              (expected > 0
                ? t("shareOfExpected", { share: share(accredited, expected), count: expected })
                : undefined),
          },
          {
            id: "present",
            label: t("presentEstimate"),
            value: data?.currentlyPresent ?? null,
            href: "/logistics/presence?tab=hours",
            context:
              accredited > 0
                ? t("shareOfAccredited", { share: share(present, accredited) })
                : undefined,
          },
          { id: "meals", label: t("mealsServed"), value: served ?? null, href: "#meals" },
          {
            id: "projects",
            label: t("submittedProjects"),
            value: data?.projects?.total ?? null,
            href: "/projects",
          },
        ]}
      />
      <TopicSections
        phase="during"
        topics={{
          people: (
            <div className="space-y-4">
              <DataTable
                columns={roleColumns}
                data={roles}
                getRowId={(row) => row.role}
                loading={stats.loading}
                error={error}
                empty={{ title: t("noAttendanceData"), art: "chart" }}
                renderMobileRow={(row) => (
                  <div className="space-y-1">
                    <p className="font-medium">{roleName(row.role)}</p>
                    <p className="text-muted-foreground text-sm">
                      {t("columnExpected")}: {row.eligible}
                    </p>
                    <p className="text-muted-foreground text-sm">
                      {t("accredited")}: {row.accredited} ({share(row.accredited, row.eligible)})
                    </p>
                    <p className="text-muted-foreground text-sm">
                      {t("columnInside")}: {row.inside} ({share(row.inside, row.accredited)})
                    </p>
                  </div>
                )}
              />
              {hasData({ rows: charts.hourly, chartType: hourlyChart }) ? (
                <ChartCard
                  title={t("hourlyFlow")}
                  rows={charts.hourly}
                  chartType={hourlyChart}
                  onChartTypeChange={setHourlyChart}
                  state={<Freshness kind={freshness} />}
                />
              ) : (
                <NoDataYet titles={[t("hourlyFlow")]} />
              )}
            </div>
          ),
          meals: (
            <DataTable
              columns={mealColumns}
              data={data?.meals ?? []}
              getRowId={(row) => String(row.activityId)}
              onRowClick={(row) => setSelectedActivity({ id: row.activityId, meal: true })}
              loading={stats.loading}
              error={error}
              empty={{ title: t("noMealScansYet"), art: "chart" }}
              renderMobileRow={(row) => (
                <MobileLinkRow
                  title={row.name}
                  onOpen={() => setSelectedActivity({ id: row.activityId, meal: true })}
                >
                  <span>
                    {t("columnAte")}: {row.distinctPeople}
                  </span>
                  <span>
                    {t("columnInsideNotEaten")}: {Math.max(0, present - row.presentAttendees)}
                  </span>
                </MobileLinkRow>
              )}
            />
          ),
          activities:
            !stats.loading && !error && (data?.activities.length ?? 0) === 0 ? (
              <p className="text-muted-foreground text-sm">{t("noActivityScansYet")}</p>
            ) : (
              <DataTable
                columns={activityColumns}
                data={data?.activities ?? []}
                getRowId={(row) => String(row.activityId)}
                loading={stats.loading}
                error={error}
                onRowClick={(row) => setSelectedActivity({ id: row.activityId, meal: false })}
                renderMobileRow={(row) => (
                  <MobileLinkRow
                    title={row.name}
                    onOpen={() => setSelectedActivity({ id: row.activityId, meal: false })}
                  >
                    <span>
                      {t("columnPeople")}: {row.attendees}
                    </span>
                    <span>
                      {t("columnShareOfInside")}: {share(row.presentAttendees, present)}
                    </span>
                  </MobileLinkRow>
                )}
              />
            ),
          projects:
            challenges.length > 0 ? (
              <ChartPanel title={t("projectsByChallenge")}>
                <StatsChart
                  type="flow"
                  title={t("projectCount", { count: data?.projects?.total ?? 0 })}
                  data={challenges}
                />
              </ChartPanel>
            ) : (
              <NoDataYet titles={[t("projectsByChallenge")]} />
            ),
        }}
      />
      <ActivityStatisticsDetail
        selected={selectedActivity}
        stats={data}
        mealPlan={selectedActivity?.meal ? planByMeal.get(selectedActivity.id) : undefined}
        connected={stats.connected}
        error={stats.error}
        onClose={() => setSelectedActivity(null)}
      />
    </div>
  );
}

/** A count with its share muted beside it; a zero or a share of nothing shows the count alone. */
function Count({ value, of }: { value: number; of: string }) {
  return (
    <span className="tabular-nums">
      {value}
      {value > 0 && of && <span className="text-muted-foreground ml-1.5 text-xs">{of}</span>}
    </span>
  );
}
