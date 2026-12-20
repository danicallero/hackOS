"use client";

import { useMemo, useState } from "react";
import { KpiStrip } from "@/components/common/kpi-strip";
import { useLocale } from "@/lib/i18n";
import type { LogisticsStats, PresenceHours } from "@/lib/logistics";
import { ChartGrid } from "./chart-card";
import { useEventChartRows } from "./event-charts";
import { hoursDistributionRows, hoursSummary } from "./event-series";
import { Freshness } from "./freshness";
import type { ApplicationStats } from "./model";
import { StaffRanking } from "./staff-ranking";
import type { StatsChartType } from "./stats-chart";
import { TopicSections } from "./topic-sections";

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
    <div className="space-y-8">
      <KpiStrip
        label={t("phaseAfter")}
        items={[
          { id: "confirmed", label: t("confirmed"), value: confirmed ?? "—" },
          {
            id: "accredited",
            label: t("accredited"),
            value: stats ? accredited : "—",
            href: "/logistics/presence?tab=people",
          },
          {
            id: "attended",
            label: t("attendedStat"),
            value: hoursLoaded ? summary.attended : "—",
            href: "/logistics/presence?tab=hours",
          },
          {
            id: "rate",
            label: t("attendanceRate"),
            value: hoursLoaded && attendanceRate !== null ? `${attendanceRate}%` : "—",
          },
          {
            id: "hours",
            label: t("averageHoursOnSite"),
            value:
              hoursLoaded && summary.averageHours !== null
                ? t("hoursShort", { value: summary.averageHours.toFixed(1) })
                : "—",
            context: hoursLoaded
              ? `${t("totalHours")}: ${t("hoursShort", { value: Math.round(summary.totalHours) })}`
              : undefined,
            href: "/logistics/presence?tab=hours",
          },
        ]}
      />
      <TopicSections
        phase="after"
        topics={{
          participation: (
            <ChartGrid
              charts={[
                {
                  title: t("participationFunnel"),
                  rows: funnelRows,
                  chartType: funnelChart,
                  onChartTypeChange: setFunnelChart,
                },
                {
                  title: t("hoursPerPerson"),
                  rows: hoursDistributionRows(hours),
                  chartType: hoursChart,
                  onChartTypeChange: setHoursChart,
                  state: <Freshness kind={error ? "incomplete" : "estimated"} />,
                },
                {
                  title: t("accreditedByRole"),
                  rows: charts.roles,
                  chartType: roleChart,
                  onChartTypeChange: setRoleChart,
                },
                {
                  title: t("hourlyFlow"),
                  rows: charts.hourly,
                  chartType: hourlyChart,
                  onChartTypeChange: setHourlyChart,
                },
              ]}
            />
          ),
          activities: (
            <ChartGrid
              charts={[
                {
                  title: t("mealsServed"),
                  rows: charts.meals,
                  chartType: mealChart,
                  onChartTypeChange: setMealChart,
                },
                {
                  title: t("activityAttendance"),
                  rows: charts.activities,
                  chartType: activityChart,
                  onChartTypeChange: setActivityChart,
                },
              ]}
            />
          ),
          team: <StaffRanking />,
        }}
      />
    </div>
  );
}
