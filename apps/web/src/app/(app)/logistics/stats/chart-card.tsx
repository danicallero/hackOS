"use client";

import { useState } from "react";
import { ChartPanel, downloadChartCsv, type PanelTone } from "@/components/common/chart-panel";
import { EmptyState } from "@/components/common/empty-state";
import { type MessageKey, useLocale } from "@/lib/i18n";
import { CityGlobe } from "./city-globe";
import {
  type ChartLegend,
  StatsChart,
  type StatsChartDatum,
  type StatsChartType,
} from "./stats-chart";

const CHART_TYPES: { type: StatsChartType; label: MessageKey }[] = [
  { type: "bar", label: "chartTypeBar" },
  { type: "pie", label: "chartTypePie" },
  { type: "line", label: "chartTypeLine" },
  { type: "globe", label: "chartTypeGlobe" },
];

/**
 * Why a chart has nothing to draw, or null when it has. Every value at zero is
 * no data; a line through a single point draws an empty axis grid, so it reads
 * as not enough. One bar or a whole pie is still an answer (everyone wore M).
 */
export function chartEmptyReason(
  rows: StatsChartDatum[],
  type: StatsChartType,
): "noDistributionData" | "notEnoughChartData" | null {
  if (!rows.some((row) => row.n !== 0)) return "noDistributionData";
  if (type === "line" && new Set(rows.map((row) => row.label)).size < 2)
    return "notEnoughChartData";
  return null;
}

export const hasData = (chart: { rows: StatsChartDatum[]; chartType: StatsChartType }) =>
  chartEmptyReason(chart.rows, chart.chartType) === null;

type ChartCardProps = React.ComponentProps<typeof ChartCard>;

/**
 * A panel with nothing to draw gets no box: its title joins one muted line at
 * the section's end, so empty frames never outnumber the charts.
 */
export function NoDataYet({ titles }: { titles: string[] }) {
  const { t } = useLocale();
  if (titles.length === 0) return null;
  return (
    <EmptyState inline art="chart" title={t("statsNoDataYet", { titles: titles.join(", ") })} />
  );
}

/** Charts two to a row; those without data are named in one line after them. */
export function ChartGrid({ charts }: { charts: ChartCardProps[] }) {
  const full = charts.filter(hasData);
  const empty = charts.filter((chart) => !hasData(chart));
  return (
    <div className="space-y-4">
      {full.length > 0 && (
        <div className="grid gap-4 lg:grid-cols-2">
          {full.map((chart) => (
            <ChartCard key={chart.title} {...chart} />
          ))}
        </div>
      )}
      <NoDataYet titles={empty.map((chart) => chart.title)} />
    </div>
  );
}

/**
 * H27: every statistics chart (before, during, after) is a `ChartPanel` whose
 * `⋯` switches bar/pie/line and exports its rows; city answers (`allowGlobe`)
 * can also be drawn on a globe.
 */
export function ChartCard({
  title,
  rows,
  chartType,
  onChartTypeChange,
  tone = "neutral",
  state,
  allowGlobe = false,
}: {
  title: string;
  rows: StatsChartDatum[];
  chartType: StatsChartType;
  onChartTypeChange?: (chartType: StatsChartType) => void;
  allowGlobe?: boolean;
  tone?: PanelTone;
  state?: React.ReactNode;
}) {
  const { t } = useLocale();
  const [legend, setLegend] = useState<ChartLegend | null>(null);
  // A globe preference never leaks into a panel that cannot draw one.
  const shownType = chartType === "globe" && !allowGlobe ? "bar" : chartType;
  // H27: a city question's long tail of one-person towns swamps bars, pies and
  // lines; those charts keep cities with two or more people, the globe keeps all.
  const plotted =
    allowGlobe && rows.some((row) => row.n > 1) ? rows.filter((row) => row.n > 1) : rows;
  const singles = rows.length - plotted.length;
  const singlesNote =
    singles > 0 ? (
      <p className="text-muted-foreground mt-2 text-sm">
        {t("cityChartSingles", { count: singles })}
      </p>
    ) : null;
  const emptyReason = chartEmptyReason(rows, shownType);
  return (
    <ChartPanel
      title={title}
      state={state}
      tone={tone}
      empty={emptyReason && t(emptyReason)}
      types={
        onChartTypeChange
          ? CHART_TYPES.filter((item) => item.type !== "globe" || allowGlobe).map((item) => ({
              value: item.type,
              label: t(item.label),
            }))
          : undefined
      }
      type={shownType}
      onTypeChange={(next) => onChartTypeChange?.(next as StatsChartType)}
      onExport={() => downloadChartCsv(title, rows)}
      series={
        shownType === "globe"
          ? undefined
          : legend?.names.map((name) => ({
              name,
              shown: legend.selected[name] !== false,
              toggle: () => legend.toggle(name),
            }))
      }
    >
      {shownType === "globe" ? (
        <CityGlobe data={rows} title={title} />
      ) : (
        <StatsChart
          data={plotted}
          type={shownType}
          title={title}
          note={singlesNote}
          onLegendChange={setLegend}
        />
      )}
    </ChartPanel>
  );
}
