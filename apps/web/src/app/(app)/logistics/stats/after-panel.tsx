"use client";

import { ClockIcon } from "@phosphor-icons/react/dist/csr/Clock";
import { DownloadSimpleIcon } from "@phosphor-icons/react/dist/csr/DownloadSimple";
import { PercentIcon } from "@phosphor-icons/react/dist/csr/Percent";
import { SealCheckIcon } from "@phosphor-icons/react/dist/csr/SealCheck";
import { UsersIcon } from "@phosphor-icons/react/dist/csr/Users";
import { useMemo, useState } from "react";
import { StatCard } from "@/components/common/stat-card";
import { Button } from "@/components/ui/button";
import { API_URL } from "@/lib/env";
import { useLocale } from "@/lib/i18n";
import type { LogisticsStats, PresenceHours } from "@/lib/logistics";
import { ChartCard } from "./chart-card";
import { useEventChartRows } from "./event-charts";
import { hoursDistributionRows, hoursSummary } from "./event-series";
import { Freshness } from "./freshness";
import type { ApplicationStats } from "./model";
import { StaffRankingSection } from "./staff-ranking";
import type { StatsChartType } from "./stats-chart";
import { TopicTabs } from "./topic-tabs";

/**
 * H27: after the event — evidence of participation and achievement: the
 * application → accreditation → attendance funnel, attendance curve, time on
 * site, and what was served and attended.
 */
export function AfterPanel({
  stats,
  applicationStats,
  hours,
  loading,
  error,
}: {
  stats: LogisticsStats | null;
  applicationStats: ApplicationStats | null;
  hours: PresenceHours[];
  loading: boolean;
  error: string | null;
}) {
  const { t } = useLocale();
  const charts = useEventChartRows(stats);
  const summary = useMemo(() => hoursSummary(hours), [hours]);
  const [funnelChart, setFunnelChart] = useState<StatsChartType>("bar");
  const [hoursChart, setHoursChart] = useState<StatsChartType>("bar");
  const [hourlyChart, setHourlyChart] = useState<StatsChartType>("line");
  const [roleChart, setRoleChart] = useState<StatsChartType>("bar");
  const [mealChart, setMealChart] = useState<StatsChartType>("bar");
  const [activityChart, setActivityChart] = useState<StatsChartType>("bar");

  const accredited = stats?.accreditedCount ?? 0;
  const confirmed = applicationStats?.overview?.confirmed;
  const attendanceRate =
    accredited === 0 ? null : Math.round((summary.attended / accredited) * 100);
  const funnelRows = [
    ...(confirmed === undefined ? [] : [{ label: t("confirmed"), n: confirmed }]),
    { label: t("accredited"), n: accredited },
    { label: t("attendedStat"), n: summary.attended },
  ];
  const hoursLoaded = !loading && !error;

  return (
    <div className="space-y-4">
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-5">
        <StatCard
          label={t("confirmed")}
          value={confirmed ?? "—"}
          icon={SealCheckIcon}
          tone="info"
        />
        <StatCard label={t("accredited")} value={stats ? accredited : "—"} icon={UsersIcon} />
        <StatCard
          label={t("attendedStat")}
          value={hoursLoaded ? summary.attended : "—"}
          icon={UsersIcon}
          tone="success"
        />
        <StatCard
          label={t("attendanceRate")}
          value={hoursLoaded && attendanceRate !== null ? `${attendanceRate}%` : "—"}
          icon={PercentIcon}
          tone="success"
        />
        <StatCard
          label={t("averageHoursOnSite")}
          value={
            hoursLoaded && summary.averageHours !== null
              ? t("hoursShort", { value: summary.averageHours.toFixed(1) })
              : "—"
          }
          hint={
            hoursLoaded
              ? `${t("totalHours")}: ${t("hoursShort", { value: Math.round(summary.totalHours) })}`
              : undefined
          }
          icon={ClockIcon}
        />
      </div>
      <TopicTabs
        label={t("statisticsTopics")}
        topics={[
          {
            value: "participation",
            label: t("topicPeople"),
            content: (
              <div className="grid gap-4 xl:grid-cols-2">
                <ChartCard
                  title={t("participationFunnel")}
                  rows={funnelRows}
                  chartType={funnelChart}
                  onChartTypeChange={setFunnelChart}
                />
                <ChartCard
                  title={t("hoursPerPerson")}
                  rows={hoursDistributionRows(hours)}
                  chartType={hoursChart}
                  onChartTypeChange={setHoursChart}
                  state={<Freshness kind={error ? "incomplete" : "estimated"} />}
                />
                <ChartCard
                  title={t("accreditedByRole")}
                  rows={charts.roles}
                  chartType={roleChart}
                  onChartTypeChange={setRoleChart}
                />
                <ChartCard
                  title={t("hourlyFlow")}
                  rows={charts.hourly}
                  chartType={hourlyChart}
                  onChartTypeChange={setHourlyChart}
                />
              </div>
            ),
          },
          {
            value: "activities",
            label: t("topicMealsActivities"),
            content: (
              <div className="grid gap-4 xl:grid-cols-2">
                <ChartCard
                  title={t("mealsServed")}
                  rows={charts.meals}
                  chartType={mealChart}
                  onChartTypeChange={setMealChart}
                />
                <ChartCard
                  title={t("activityAttendance")}
                  rows={charts.activities}
                  chartType={activityChart}
                  onChartTypeChange={setActivityChart}
                />
              </div>
            ),
          },
          {
            value: "team",
            label: t("topicTeam"),
            content: <StaffRankingSection />,
          },
        ]}
      />
      <Button asChild variant="outline">
        <a href={`${API_URL}/api/exports/attendance.csv`}>
          <DownloadSimpleIcon className="size-4" aria-hidden="true" />
          {t("exportAttendance")}
        </a>
      </Button>
    </div>
  );
}
