"use client";

import { useState } from "react";
import { ChartPanel, downloadChartCsv, type PanelTone } from "@/components/common/chart-panel";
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

/** A chart whose every value is zero has nothing to show either. */
const hasData = (rows: StatsChartDatum[]) => rows.some((row) => row.n !== 0);

type ChartCardProps = React.ComponentProps<typeof ChartCard>;

/**
 * Charts two to a row: those with data first, then the empty ones, so an empty
 * one-line pane never sits beside a full chart and leaves a ragged pair (R57).
 */
export function ChartGrid({ charts }: { charts: ChartCardProps[] }) {
  const full = charts.filter((chart) => hasData(chart.rows));
  const empty = charts.filter((chart) => !hasData(chart.rows));
  return (
    <div className="space-y-4">
      {[full, empty]
        .filter((group) => group.length > 0)
        .map((group) => (
          <div key={group === full ? "full" : "empty"} className="grid gap-4 lg:grid-cols-2">
            {group.map((chart) => (
              <ChartCard key={chart.title} {...chart} />
            ))}
          </div>
        ))}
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
  return (
    <ChartPanel
      title={title}
      state={state}
      tone={tone}
      empty={hasData(rows) ? null : t("noDistributionData")}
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
