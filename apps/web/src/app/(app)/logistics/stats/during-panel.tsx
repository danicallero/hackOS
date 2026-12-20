"use client";

import { BowlFoodIcon } from "@phosphor-icons/react/dist/csr/BowlFood";
import { FolderIcon } from "@phosphor-icons/react/dist/csr/Folder";
import { SealCheckIcon } from "@phosphor-icons/react/dist/csr/SealCheck";
import { SignInIcon } from "@phosphor-icons/react/dist/csr/SignIn";
import { useState } from "react";
import { type Column, DataTable } from "@/components/common/data-table";
import { EmptyState } from "@/components/common/empty-state";
import { MobileLinkRow } from "@/components/common/mobile-row";
import { SectionCard } from "@/components/common/section-card";
import { StatCard } from "@/components/common/stat-card";
import { useLocale } from "@/lib/i18n";
import type { LogisticsStats, MealPlanSummary } from "@/lib/logistics";
import { ActivityStatisticsDetail } from "./activity-statistics-detail";
import { attendanceByRole, percent, type RoleAttendance } from "./attendance";
import { ChartCard } from "./chart-card";
import { useEventChartRows } from "./event-charts";
import { Freshness } from "./freshness";
import { errorMessage, FRESHNESS_LABEL_KEYS, type FreshnessKind } from "./model";
import { StatsChart, type StatsChartType } from "./stats-chart";
import { TopicTabs } from "./topic-tabs";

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
    return value === null ? "—" : `${value}%`;
  };
  const roleColumns: Column<RoleAttendance>[] = [
    { id: "role", header: t("columnRole"), cell: (row) => row.role, sortValue: (row) => row.role },
    {
      id: "expected",
      header: t("columnExpected"),
      align: "right",
      cell: (row) => row.eligible,
      sortValue: (row) => row.eligible,
    },
    {
      id: "accredited",
      header: t("accredited"),
      align: "right",
      cell: (row) => <Count value={row.accredited} of={share(row.accredited, row.eligible)} />,
      sortValue: (row) => row.accredited,
    },
    {
      id: "inside",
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
      header: t("columnAte"),
      align: "right",
      cell: (row) => row.distinctPeople,
      sortValue: (row) => row.distinctPeople,
    },
    {
      id: "waiting",
      header: t("columnInsideNotEaten"),
      align: "right",
      cell: (row) => Math.max(0, present - row.presentAttendees),
      sortValue: (row) => present - row.presentAttendees,
    },
    {
      id: "planned",
      header: t("columnPlanned"),
      align: "right",
      cell: (row) => planByMeal.get(row.activityId)?.attending ?? "—",
      sortValue: (row) => planByMeal.get(row.activityId)?.attending ?? -1,
    },
    {
      id: "repeat",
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
      header: t("columnScans"),
      align: "right",
      cell: (row) => row.scans,
      sortValue: (row) => row.scans,
    },
    {
      id: "attendees",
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
    <div className="space-y-4">
      <div className="grid grid-cols-2 gap-3 xl:grid-cols-4">
        <StatCard
          label={t("accredited")}
          value={data?.accreditedCount ?? "—"}
          icon={SealCheckIcon}
          hint={
            notLive ??
            (expected > 0
              ? t("shareOfExpected", { share: share(accredited, expected), count: expected })
              : undefined)
          }
        />
        <StatCard
          label={t("presentEstimate")}
          value={data?.currentlyPresent ?? "—"}
          icon={SignInIcon}
          hint={
            accredited > 0
              ? t("shareOfAccredited", { share: share(present, accredited) })
              : undefined
          }
        />
        <StatCard label={t("mealsServed")} value={served ?? "—"} icon={BowlFoodIcon} />
        <StatCard
          label={t("submittedProjects")}
          value={data?.projects?.total ?? "—"}
          icon={FolderIcon}
        />
      </div>
      <TopicTabs
        label={t("statisticsTopics")}
        topics={[
          {
            value: "people",
            label: t("topicPeople"),
            content: (
              <>
                <DataTable
                  columns={roleColumns}
                  data={roles}
                  getRowId={(row) => row.role}
                  loading={stats.loading}
                  error={error}
                  empty={{ title: t("noAttendanceData") }}
                  renderMobileRow={(row) => (
                    <div className="space-y-1">
                      <p className="font-medium">{row.role}</p>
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
                <ChartCard
                  title={t("hourlyFlow")}
                  rows={charts.hourly}
                  chartType={hourlyChart}
                  onChartTypeChange={setHourlyChart}
                  state={<Freshness kind={freshness} />}
                />
              </>
            ),
          },
          {
            value: "meals",
            label: t("meals"),
            content: (
              <DataTable
                columns={mealColumns}
                data={data?.meals ?? []}
                getRowId={(row) => String(row.activityId)}
                onRowClick={(row) => setSelectedActivity({ id: row.activityId, meal: true })}
                loading={stats.loading}
                error={error}
                empty={{ title: t("noMealScansYet") }}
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
          },
          {
            value: "activities",
            label: t("topicActivities"),
            content: (
              <DataTable
                columns={activityColumns}
                data={data?.activities ?? []}
                getRowId={(row) => String(row.activityId)}
                loading={stats.loading}
                error={error}
                empty={{ title: t("noActivityScansYet") }}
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
          },
          {
            value: "projects",
            label: t("topicProjects"),
            content: (
              <SectionCard title={t("projectsByChallenge")}>
                {challenges.length > 0 ? (
                  <StatsChart
                    type="flow"
                    title={t("projectCount", { count: data?.projects?.total ?? 0 })}
                    data={challenges}
                  />
                ) : (
                  <EmptyState inline title={t("noChallengesYet")} />
                )}
              </SectionCard>
            ),
          },
        ]}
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

function Count({ value, of }: { value: number; of: string }) {
  return (
    <span className="tabular-nums">
      {value} <span className="text-muted-foreground text-xs">{of}</span>
    </span>
  );
}
