"use client";

import type {
  BarSeriesOption,
  LineSeriesOption,
  PieSeriesOption,
  SankeySeriesOption,
} from "echarts/charts";
import { BarChart, LineChart as EChartsLineChart, PieChart, SankeyChart } from "echarts/charts";
import type {
  AriaComponentOption,
  AxisPointerComponentOption,
  GridComponentOption,
  LegendComponentOption,
  TitleComponentOption,
  TooltipComponentOption,
} from "echarts/components";
import {
  AriaComponent,
  AxisPointerComponent,
  GridComponent,
  LegendComponent,
  TitleComponent,
  TooltipComponent,
} from "echarts/components";
import type { ComposeOption, ECElementEvent, EChartsType } from "echarts/core";
import * as echarts from "echarts/core";
import { SVGRenderer } from "echarts/renderers";
import { useEffect, useMemo, useRef, useState } from "react";
import { useLocale } from "@/lib/i18n";

/** `globe` is rendered by `CityGlobe`, never by `StatsChart`. */
export type StatsChartType = "bar" | "pie" | "line" | "globe";
/** `flow` splits one total, named by `title`, into its parts. */
export type PlotChartType = Exclude<StatsChartType, "globe"> | "flow";

export interface StatsChartDatum {
  label: string;
  n: number;
  daily?: number;
  /** Flow only: a stable palette slot, so a part keeps its colour as the ranking moves. */
  colorIndex?: number;
  /** Optional series name for a shared tooltip/data key. */
  series?: string;
}

type StatsChartOption = ComposeOption<
  | BarSeriesOption
  | LineSeriesOption
  | PieSeriesOption
  | SankeySeriesOption
  | AriaComponentOption
  | AxisPointerComponentOption
  | GridComponentOption
  | LegendComponentOption
  | TitleComponentOption
  | TooltipComponentOption
>;

interface ChartPalette {
  colors: string[];
  foreground: string;
  muted: string;
  border: string;
  surface: string;
  fontFamily: string;
}

const CHART_COLOR_TOKENS = ["--chart-1", "--chart-2", "--chart-3", "--chart-4", "--chart-5"];

echarts.use([
  AriaComponent,
  AxisPointerComponent,
  BarChart,
  EChartsLineChart,
  GridComponent,
  LegendComponent,
  PieChart,
  SankeyChart,
  SVGRenderer,
  TitleComponent,
  TooltipComponent,
]);

export function StatsChart({
  data,
  type,
  title,
  height,
  note,
}: {
  data: StatsChartDatum[];
  type: PlotChartType;
  title: string;
  height?: number | string;
  /** A line between the chart and its data, e.g. what the chart leaves out. */
  note?: React.ReactNode;
}) {
  const { t } = useLocale();
  const [selected, setSelected] = useState<Record<string, boolean>>({});
  const selectedRef = useRef<Record<string, boolean>>({});
  const legendNames = useMemo(
    () => [...new Set(data.map((row) => chartLegendName(row, type, title)))],
    [data, title, type],
  );
  const chartElement = useRef<HTMLDivElement>(null);
  const chartInstance = useRef<EChartsType | null>(null);
  const chartHeight =
    height ??
    (type === "bar"
      ? Math.max(96, Math.min(512, data.length * 34 + 16))
      : type === "flow"
        ? Math.max(240, data.length * 48)
        : 280);

  useEffect(() => {
    const element = chartElement.current;
    if (!element) return;

    const chart = echarts.init(element, undefined, { renderer: "svg" });
    chartInstance.current = chart;
    const resizeObserver = new ResizeObserver(() => {
      if (!chart.isDisposed()) chart.resize();
    });
    resizeObserver.observe(element);

    return () => {
      resizeObserver.disconnect();
      chart.dispose();
      chartInstance.current = null;
    };
  }, []);

  useEffect(() => {
    const chart = chartInstance.current;
    const element = chartElement.current;
    if (!chart || !element) return;

    const renderChart = () => {
      if (chart.isDisposed()) return;
      selectedRef.current = Object.fromEntries(
        legendNames.map((name) => [name, selectedRef.current[name] ?? true]),
      );
      chart.setOption(
        createStatsChartOption(data, type, title, readChartPalette(element), selectedRef.current),
        { notMerge: true, lazyUpdate: true },
      );
    };
    renderChart();
    const onLegendSelect = (event: unknown) => {
      const { selected } = event as { selected: Record<string, boolean> };
      selectedRef.current = selected;
      setSelected(selected);
    };
    chart.on("legendselectchanged", onLegendSelect);
    // H27: next-themes can update the root class after React's theme effect.
    const themeObserver = new MutationObserver(renderChart);
    themeObserver.observe(element.ownerDocument.documentElement, {
      attributes: true,
      attributeFilter: ["class"],
    });
    let activeLegend: string | null = null;
    const updateLegend = (name: string | null) => {
      if (activeLegend === name || chart.isDisposed()) return;
      activeLegend = name;
      chart.setOption(
        {
          legend: {
            formatter: (entry: string) => (entry === name ? `{active|${entry}}` : entry),
          },
        },
        { silent: true },
      );
    };
    const onMouseOver = (event: ECElementEvent) => {
      if (event.componentType !== "series") return;
      updateLegend(type === "pie" ? event.name : (event.seriesName ?? null));
    };
    const clearLegend = () => updateLegend(null);
    chart.on("mouseover", onMouseOver);
    chart.on("mouseout", clearLegend);
    chart.on("globalout", clearLegend);
    return () => {
      themeObserver.disconnect();
      if (chart.isDisposed()) return;
      chart.off("legendselectchanged", onLegendSelect);
      chart.off("mouseover", onMouseOver);
      chart.off("mouseout", clearLegend);
      chart.off("globalout", clearLegend);
    };
  }, [data, legendNames, title, type]);

  return (
    <div className="@container min-w-0">
      <div
        className={
          type === "bar" && height === undefined
            ? "max-h-[32rem] min-w-0 overflow-y-auto"
            : "min-w-0"
        }
      >
        <div
          ref={chartElement}
          role="img"
          aria-label={title}
          className="min-w-0"
          style={{ height: chartHeight }}
        />
      </div>
      {note}
      <details className="mt-2 text-sm">
        <summary className="button-interaction text-muted-foreground cursor-pointer rounded px-1 py-1 text-xs">
          {t("statsChartData")}
        </summary>
        <fieldset className="mt-2 min-w-0 space-y-2" hidden={type === "flow"}>
          <legend className="sr-only">{title}</legend>
          {legendNames.map((name) => (
            <label key={name} className="flex items-start gap-2 py-1">
              <input
                type="checkbox"
                className="mt-1 shrink-0"
                checked={selected[name] !== false}
                onChange={() =>
                  chartInstance.current?.dispatchAction({ type: "legendToggleSelect", name })
                }
              />
              <span className="min-w-0 break-words">{name}</span>
            </label>
          ))}
        </fieldset>
        <ul aria-label={title} className="mt-3 space-y-1">
          {data.map((row) => (
            <li key={`${row.series ?? ""}:${row.label}`} className="break-words">
              {row.series ? `${row.series}: ${row.label}` : row.label}: {row.n}
              {row.daily !== undefined && (
                <small className="text-muted-foreground ml-2">+{row.daily}</small>
              )}
            </li>
          ))}
        </ul>
      </details>
    </div>
  );
}

function chartLegendName(row: StatsChartDatum, type: PlotChartType, title: string): string {
  return type === "line"
    ? row.series || title
    : row.series
      ? `${row.series}: ${row.label}`
      : row.label;
}

function createStatsChartOption(
  data: StatsChartDatum[],
  type: PlotChartType,
  title: string,
  palette: ChartPalette,
  selected: Record<string, boolean>,
): StatsChartOption {
  const cumulative = data.some((row) => row.daily !== undefined);
  const legendCounts = new Map<string, number>();
  for (const row of data) {
    const name = chartLegendName(row, type, title);
    legendCounts.set(
      name,
      cumulative
        ? Math.max(legendCounts.get(name) ?? 0, row.n)
        : (legendCounts.get(name) ?? 0) + row.n,
    );
  }
  const common: StatsChartOption = {
    animation: false,
    color: palette.colors,
    textStyle: { color: palette.foreground, fontFamily: palette.fontFamily },
    aria: {
      enabled: true,
      description: title,
      decal: {
        show: !cumulative,
        decals: {
          symbol: "rect",
          symbolSize: 1,
          dashArrayX: [1, 0],
          dashArrayY: [4, 5],
          rotation: -Math.PI / 4,
          color: "rgba(0, 0, 0, 0.22)",
        },
      },
    },
    legend: {
      type: "scroll",
      selected,
      data: [...legendCounts].map(([name, count]) => ({
        name,
        tooltip: { show: true, formatter: String(count) },
      })),
      bottom: 4,
      left: "center",
      textStyle: {
        color: palette.foreground,
        fontFamily: palette.fontFamily,
        fontSize: 12,
        rich: {
          active: {
            color: palette.foreground,
            fontWeight: 700,
            backgroundColor: palette.border,
            borderRadius: 3,
            padding: [2, 3],
          },
        },
      },
      pageTextStyle: { color: palette.muted },
      pageIconColor: palette.foreground,
      pageIconInactiveColor: palette.border,
      itemWidth: 16,
      itemHeight: 10,
      tooltip: { show: true },
    },
    tooltip: {
      trigger: type === "line" ? "axis" : "item",
      renderMode: "html",
      confine: true,
      transitionDuration: 0,
      hideDelay: 80,
      displayTransition: false,
      backgroundColor: palette.surface,
      borderColor: palette.border,
      borderWidth: 1,
      borderRadius: 7,
      padding: [8, 10],
      textStyle: { color: palette.foreground, fontFamily: palette.fontFamily, fontSize: 13 },
      extraCssText: "box-shadow: 0 4px 14px rgb(15 23 42 / 18%);",
      ...(cumulative && type === "line"
        ? {
            formatter: (params: unknown) => {
              const point = (params as Array<{ dataIndex: number }>)[0];
              const row = point && data[point.dataIndex];
              if (!row) return "";
              const wrapper = document.createElement("div");
              const date = document.createElement("div");
              date.textContent = row.label;
              const total = document.createElement("strong");
              total.textContent = String(row.n);
              const delta = document.createElement("small");
              delta.textContent = `+${row.daily}`;
              delta.style.cssText = "display:block;opacity:0.7";
              wrapper.append(date, total, delta);
              return wrapper;
            },
          }
        : {}),
      axisPointer: {
        type: "line",
        axis: type === "bar" ? "y" : "x",
        snap: true,
        // Bars and lines use z=2 and z=3; keep the cursor guide behind them.
        z: 1,
        triggerEmphasis: false,
        animation: false,
        lineStyle: { color: palette.muted, opacity: 0.55, type: "dashed", width: 1 },
      },
    },
  };

  if (type === "pie") {
    const total = data.reduce((sum, row) => sum + row.n, 0);
    const pieData =
      total === 0
        ? [
            ...data.map((row, index) => ({
              name: row.series ? `${row.series}: ${row.label}` : row.label,
              value: 0,
              itemStyle: { color: palette.colors[index % palette.colors.length] },
            })),
            {
              name: title,
              value: 1,
              itemStyle: { color: palette.border },
              tooltip: { show: false },
            },
          ]
        : data.map((row, index) => ({
            name: row.series ? `${row.series}: ${row.label}` : row.label,
            value: row.n,
            itemStyle: { color: palette.colors[index % palette.colors.length] },
          }));

    return {
      ...common,
      title: {
        text: String(total),
        left: "center",
        top: "39%",
        textStyle: {
          color: palette.foreground,
          fontFamily: palette.fontFamily,
          fontSize: 24,
          fontWeight: 600,
        },
      },
      series: [
        {
          name: "",
          type: "pie",
          radius: ["46%", "66%"],
          center: ["50%", "44%"],
          avoidLabelOverlap: true,
          label: { show: false },
          labelLine: { show: false },
          itemStyle: { borderColor: palette.surface, borderWidth: 3 },
          emphasis: { scale: false, focus: "self" },
          data: pieData,
        },
      ],
    };
  }

  if (type === "flow") {
    const colorOf = (row: StatsChartDatum, index: number) =>
      palette.colors[(row.colorIndex ?? index) % palette.colors.length];
    return {
      ...common,
      legend: { show: false },
      aria: { enabled: true, description: title, decal: { show: false } },
      series: [
        {
          type: "sankey",
          left: 4,
          right: 190,
          top: 8,
          bottom: 8,
          nodeWidth: 14,
          nodeGap: 14,
          layoutIterations: 0,
          draggable: false,
          emphasis: { focus: "adjacency" },
          lineStyle: { opacity: 0.4, curveness: 0.5 },
          itemStyle: { color: palette.muted, borderWidth: 0 },
          label: { color: palette.foreground, fontSize: 12, width: 176, overflow: "truncate" },
          data: [
            { name: "total", label: { position: "right", formatter: title } },
            // Ids keep challenges with the same title apart.
            ...data.map((row, index) => ({
              name: String(index),
              label: { formatter: `${row.label}: ${row.n}` },
              itemStyle: { color: colorOf(row, index) },
            })),
          ],
          links: data.map((row, index) => ({
            source: "total",
            target: String(index),
            value: row.n,
            lineStyle: { color: colorOf(row, index) },
          })),
          tooltip: {
            formatter: (params: unknown) => {
              const { dataType, data: item } = params as {
                dataType: string;
                data: { name?: string; target?: string };
              };
              const row = data[Number(dataType === "edge" ? item.target : item.name)];
              const element = document.createElement("div");
              element.textContent = row ? `${row.label}: ${row.n}` : title;
              return element;
            },
          },
        },
      ],
    };
  }

  if (type === "bar") {
    const labels = data.map((row) => (row.series ? `${row.series}: ${row.label}` : row.label));
    const seriesOrder = [...new Set(data.map((row) => row.series ?? ""))];
    return {
      ...common,
      // Each bar is named on its axis, so a legend would only repeat those names.
      legend: { ...common.legend, show: false },
      aria: { enabled: true, description: title, decal: { show: seriesOrder.length > 1 } },
      grid: { left: 0, right: 40, top: 4, bottom: 4, containLabel: true },
      xAxis: {
        type: "value",
        min: 0,
        max: ({ max }) => Math.max(1, Math.ceil(max)),
        minInterval: 1,
        // Every bar carries its value, so the value axis would only take room.
        axisLabel: { show: false },
        axisLine: { show: false },
        axisTick: { show: false },
        splitLine: { show: false },
      },
      yAxis: {
        type: "category",
        inverse: true,
        data: labels,
        axisLabel: {
          color: palette.foreground,
          fontSize: 12,
          width: 200,
          overflow: "truncate",
        },
        axisLine: { show: false },
        axisTick: { show: false },
      },
      series: data.map((row, index) => ({
        name: labels[index],
        type: "bar",
        barGap: "-100%",
        barMaxWidth: 22,
        itemStyle: {
          color: palette.colors[seriesOrder.indexOf(row.series ?? "") % palette.colors.length],
          borderRadius: [0, 4, 4, 0],
        },
        label: {
          show: true,
          position: "right",
          color: palette.foreground,
          fontSize: 11,
          fontWeight: 500,
        },
        emphasis: { focus: "series" },
        data: data.map((_, rowIndex) => (rowIndex === index ? row.n : null)),
      })),
    };
  }

  const categories = [...new Set(data.map((row) => row.label))];
  const grouped = new Map<string, Map<string, number>>();
  for (const row of data) {
    const name = row.series || title;
    const values = grouped.get(name) ?? new Map<string, number>();
    values.set(row.label, row.n);
    grouped.set(name, values);
  }
  const seriesNames = [...grouped.keys()];

  return {
    ...common,
    legend: { ...common.legend, bottom: undefined, top: 0, left: "right" },
    grid: {
      left: 0,
      right: 16,
      top: seriesNames.length > 1 ? 32 : 8,
      bottom: categories.length > 12 ? 40 : 4,
      containLabel: true,
    },
    xAxis: {
      type: "category",
      boundaryGap: false,
      data: categories,
      axisLabel: {
        color: palette.muted,
        fontSize: 11,
        hideOverlap: true,
        rotate: categories.length > 12 ? 35 : 0,
        margin: 12,
      },
      axisLine: { lineStyle: { color: palette.border } },
      axisTick: { show: false },
    },
    yAxis: {
      type: "value",
      min: 0,
      minInterval: 1,
      splitNumber: 4,
      axisLabel: { color: palette.muted, fontSize: 11 },
      axisLine: { show: false },
      axisTick: { show: false },
      splitLine: { lineStyle: { color: palette.border, opacity: 0.55, type: "dashed" } },
    },
    series: seriesNames.map((name, index) => ({
      name,
      type: "line",
      data: categories.map((category) => grouped.get(name)?.get(category) ?? null),
      showSymbol: cumulative ? false : categories.length <= 28,
      ...(cumulative ? { areaStyle: { opacity: 0.18 } } : {}),
      symbol: "circle",
      symbolSize: 7,
      connectNulls: false,
      lineStyle: { color: palette.colors[index % palette.colors.length], width: 2.5 },
      itemStyle: { color: palette.colors[index % palette.colors.length] },
      emphasis: { focus: "series", scale: 1 },
    })),
  };
}

function readChartPalette(element: HTMLDivElement): ChartPalette {
  const computed = window.getComputedStyle(element);
  const canvas = element.ownerDocument.createElement("canvas");
  canvas.width = canvas.height = 1;
  const context = canvas.getContext("2d", { willReadFrequently: true });
  if (!context) throw new Error("Chart colors require a 2D canvas context");
  return {
    colors: CHART_COLOR_TOKENS.map((token) => resolveThemeColor(element, token, context)),
    foreground: resolveThemeColor(element, "--foreground", context),
    muted: resolveThemeColor(element, "--muted-foreground", context),
    border: resolveThemeColor(element, "--border", context),
    surface: resolveThemeColor(element, "--popover", context),
    fontFamily: computed.fontFamily,
  };
}

export function resolveThemeColor(
  element: HTMLDivElement,
  token: string,
  context: CanvasRenderingContext2D,
): string {
  const probe = element.ownerDocument.createElement("span");
  probe.style.cssText = "position:absolute;visibility:hidden;pointer-events:none";
  probe.style.color = `var(${token})`;
  element.append(probe);
  const color = element.ownerDocument.defaultView?.getComputedStyle(probe).color;
  probe.remove();
  return toChartColor(color || window.getComputedStyle(element).color, context);
}

// H27: ECharts' emphasis color parser cannot read CSS color(srgb …) or oklch(…).
function toChartColor(color: string, context: CanvasRenderingContext2D): string {
  context.clearRect(0, 0, 1, 1);
  context.fillStyle = color;
  context.fillRect(0, 0, 1, 1);
  const [r, g, b, a] = context.getImageData(0, 0, 1, 1).data;
  return `rgba(${r}, ${g}, ${b}, ${a / 255})`;
}
