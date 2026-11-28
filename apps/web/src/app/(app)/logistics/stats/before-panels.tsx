"use client";

import {
  closestCenter,
  DndContext,
  type DragEndEvent,
  DragOverlay,
  type DragStartEvent,
} from "@dnd-kit/core";
import {
  arrayMove,
  rectSortingStrategy,
  SortableContext,
  type SortingStrategy,
  useSortable,
} from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import { ArrowCounterClockwiseIcon } from "@phosphor-icons/react/dist/csr/ArrowCounterClockwise";
import { ArrowDownIcon } from "@phosphor-icons/react/dist/csr/ArrowDown";
import { ArrowLeftIcon } from "@phosphor-icons/react/dist/csr/ArrowLeft";
import { ArrowRightIcon } from "@phosphor-icons/react/dist/csr/ArrowRight";
import { ArrowUpIcon } from "@phosphor-icons/react/dist/csr/ArrowUp";
import { ClockIcon } from "@phosphor-icons/react/dist/csr/Clock";
import { EyeIcon } from "@phosphor-icons/react/dist/csr/Eye";
import { EyeSlashIcon } from "@phosphor-icons/react/dist/csr/EyeSlash";
import { FileTextIcon } from "@phosphor-icons/react/dist/csr/FileText";
import { HourglassIcon } from "@phosphor-icons/react/dist/csr/Hourglass";
import { SealCheckIcon } from "@phosphor-icons/react/dist/csr/SealCheck";
import { ShieldSlashIcon } from "@phosphor-icons/react/dist/csr/ShieldSlash";
import { TimerIcon } from "@phosphor-icons/react/dist/csr/Timer";
import { UserMinusIcon } from "@phosphor-icons/react/dist/csr/UserMinus";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  DragHandle,
  dragOverlayDropAnimation,
  useReducedDragMotion,
} from "@/components/common/drag-handle";
import { EmptyState } from "@/components/common/empty-state";
import { IconButton } from "@/components/common/icon-button";
import { SectionCard } from "@/components/common/section-card";
import { StatCard, type StatTone, statToneSurfaceClass } from "@/components/common/stat-card";
import { useSortableSensors } from "@/components/common/use-sortable-sensors";
import { Button } from "@/components/ui/button";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { formatEventDate } from "@/lib/datetime";
import { type MessageKey, pickText, type Translate, useLocale } from "@/lib/i18n";
import { uiPrefsApi } from "@/lib/logistics";
import { cn } from "@/lib/utils";
import { ChartCard } from "./chart-card";
import { cumulativeDailyRows } from "./cumulative-series";
import { applicationFunnel } from "./funnel";
import type { ApplicationStats } from "./model";
import type { StatsChartDatum, StatsChartType } from "./stats-chart";
import {
  defaultStatsChartType,
  defaultStatsPanelSize,
  type StatsLayoutConfig,
  sanitizeStatsLayout,
} from "./stats-layout";

const STORAGE_KEY = "hackos:applicationStatsLayouts:v1";

interface DistributionDefinition {
  key: string;
  title: string;
  rows: StatsChartDatum[];
  defaultChart: StatsChartType;
  /** City answers can be drawn on the globe. */
  allowGlobe?: boolean;
}

const STAT_TONES: StatTone[] = ["neutral", "success", "danger", "warning", "info"];

const DEFAULT_OVERVIEW_TONES: Record<string, StatTone> = {
  submitted: "info",
  review: "info",
  waitlist: "warning",
  places: "neutral",
  accepted: "success",
  confirmed: "success",
  rejected: "danger",
  rate: "success",
  declined: "warning",
  expired: "warning",
  available: "info",
  time: "neutral",
};

// H27: sorting changes each panel's position, never its saved dimensions.
const sizePreservingRectSortingStrategy: SortingStrategy = (args) => {
  const transform = rectSortingStrategy(args);
  return transform ? { ...transform, scaleX: 1, scaleY: 1 } : null;
};

const BASE_PANEL_LABELS: Record<string, MessageKey> = {
  overview: "statisticsOverviewPanel",
  "shirt-sizes": "shirtSizeDistribution",
  "food-intolerances": "dietaryDistribution",
  "applications-over-time": "applicationsOverTime",
  "confirmations-over-time": "confirmationsOverTime",
  "applications-by-hour": "submissionsByHour",
  "applications-by-day-of-week": "submissionsByDay",
};

function panelKeysForStats(stats: ApplicationStats | null): string[] {
  if (!stats) return ["overview"];
  if (stats.panel_keys && stats.panel_keys.length > 0) return stats.panel_keys;
  const keys: string[] = [];
  if (stats.counts_by_status !== undefined) keys.push("overview");
  if (stats.shirt_sizes_confirmed !== undefined) keys.push("shirt-sizes");
  if (stats.food_intolerances_confirmed !== undefined) keys.push("food-intolerances");
  if (stats.time_series?.submissions_by_day !== undefined) keys.push("applications-over-time");
  if (stats.time_series?.confirmations_by_day !== undefined) keys.push("confirmations-over-time");
  if (stats.time_series?.submissions_by_hour_of_day !== undefined)
    keys.push("applications-by-hour");
  if (stats.time_series?.submissions_by_day_of_week !== undefined)
    keys.push("applications-by-day-of-week");
  for (const field of stats.field_distributions ?? [])
    keys.push(`field:${field.field.key.toLowerCase()}`);
  return keys;
}

function panelTitle(key: string, labels: Map<string, string>, t: Translate): string {
  const base = BASE_PANEL_LABELS[key];
  return base ? t(base) : (labels.get(key) ?? key.replace(/^field:/, "").replaceAll(/[-_.]/g, " "));
}

function readLocalLayout(layoutKey: string): unknown {
  try {
    const raw = JSON.parse(localStorage.getItem(`${STORAGE_KEY}:${layoutKey}`) ?? "null");
    return raw;
  } catch {
    return null;
  }
}

function writeLocalLayout(layoutKey: string, layout: StatsLayoutConfig): void {
  try {
    localStorage.setItem(`${STORAGE_KEY}:${layoutKey}`, JSON.stringify(layout));
  } catch {
    // localStorage is an acceleration only; the account preference remains authoritative.
  }
}

export function BeforePanels({
  applicationId,
  layoutKey,
  stats,
  loading,
  error,
  onRetry,
  editMode = false,
}: {
  applicationId: number | null;
  layoutKey?: string;
  stats: ApplicationStats | null;
  loading: boolean;
  error: string | null;
  onRetry: () => void;
  editMode?: boolean;
}) {
  const reducedDragMotion = useReducedDragMotion();
  const [activePanel, setActivePanel] = useState<string | null>(null);
  const [activePanelSize, setActivePanelSize] = useState<{ width: number; height: number } | null>(
    null,
  );
  const { language, t } = useLocale();
  const resolvedLayoutKey = layoutKey ?? (applicationId ? String(applicationId) : "");
  const availablePanelKeys = useMemo(() => panelKeysForStats(stats), [stats]);
  const [layout, setLayout] = useState<StatsLayoutConfig>(() =>
    sanitizeStatsLayout(null, ["overview"]),
  );
  const loadedLayout = useRef<string | null>(null);
  const availablePanelKeysRef = useRef(availablePanelKeys);
  availablePanelKeysRef.current = availablePanelKeys;
  const rawLayouts = useRef<Record<string, unknown>>({});
  const storedLayouts = useRef<Record<string, unknown>>({});

  useEffect(() => {
    if (!resolvedLayoutKey || loadedLayout.current === resolvedLayoutKey) return;
    loadedLayout.current = resolvedLayoutKey;
    const local = readLocalLayout(resolvedLayoutKey);
    rawLayouts.current[resolvedLayoutKey] = local;
    setLayout(sanitizeStatsLayout(local, availablePanelKeysRef.current));
    let active = true;
    uiPrefsApi
      .get()
      .then((prefs) => {
        if (!active) return;
        const remoteStore =
          prefs.applicationStatsLayouts && typeof prefs.applicationStatsLayouts === "object"
            ? (prefs.applicationStatsLayouts as Record<string, unknown>)
            : {};
        storedLayouts.current = remoteStore;
        const remote = remoteStore[resolvedLayoutKey] ?? prefs.applicationStatsPanels;
        if (remote) {
          rawLayouts.current[resolvedLayoutKey] = remote;
          const next = sanitizeStatsLayout(remote, availablePanelKeysRef.current);
          setLayout(next);
          writeLocalLayout(resolvedLayoutKey, next);
        }
      })
      .catch(() => {
        // The local copy keeps the dashboard usable while offline.
      });
    return () => {
      active = false;
    };
  }, [resolvedLayoutKey]);

  useEffect(() => {
    if (!resolvedLayoutKey) return;
    const raw = rawLayouts.current[resolvedLayoutKey];
    if (raw !== undefined) setLayout(sanitizeStatsLayout(raw, availablePanelKeys));
  }, [resolvedLayoutKey, availablePanelKeys]);

  const effectiveLayout = useMemo(
    () => sanitizeStatsLayout(layout, availablePanelKeys),
    [availablePanelKeys, layout],
  );
  const labels = useMemo(
    () =>
      new Map(
        (stats?.field_distributions ?? []).map((distribution) => [
          `field:${distribution.field.key.toLowerCase()}`,
          pickText(distribution.field.statistics?.label ?? distribution.field.label, language),
        ]),
      ),
    [language, stats?.field_distributions],
  );

  const saveLayout = useCallback(
    (next: StatsLayoutConfig) => {
      setLayout(next);
      if (!resolvedLayoutKey) return;
      rawLayouts.current[resolvedLayoutKey] = next;
      writeLocalLayout(resolvedLayoutKey, next);
      const nextStore = { ...storedLayouts.current, [resolvedLayoutKey]: next };
      storedLayouts.current = nextStore;
      // Layout is also kept locally above; the account sync is best-effort.
      void uiPrefsApi.set("applicationStatsLayouts", nextStore).catch(() => {});
    },
    [resolvedLayoutKey],
  );

  const togglePanel = (panelKey: string) => {
    const hidden = effectiveLayout.hidden.includes(panelKey)
      ? effectiveLayout.hidden.filter((key) => key !== panelKey)
      : [...effectiveLayout.hidden, panelKey];
    saveLayout({ ...effectiveLayout, hidden });
  };

  const definitions = useMemo(
    () => buildDistributionDefinitions(stats, language, t),
    [language, stats, t],
  );
  const definitionByKey = useMemo(
    () => new Map(definitions.map((definition) => [definition.key, definition])),
    [definitions],
  );
  const visibleKeys = effectiveLayout.order.filter(
    (key) => availablePanelKeys.includes(key) && !effectiveLayout.hidden.includes(key),
  );
  const gridKeys = effectiveLayout.order.filter((key) => availablePanelKeys.includes(key));
  const renderedKeys = editMode ? gridKeys : visibleKeys;

  const sensors = useSortableSensors();

  const onPanelDragEnd = (event: DragEndEvent) => {
    setActivePanel(null);
    setActivePanelSize(null);
    if (!editMode || !event.over || event.active.id === event.over.id) return;
    const from = effectiveLayout.order.indexOf(String(event.active.id));
    const to = effectiveLayout.order.indexOf(String(event.over.id));
    if (from === -1 || to === -1) return;
    saveLayout({ ...effectiveLayout, order: arrayMove(effectiveLayout.order, from, to) });
  };

  const onPanelDragStart = ({ active }: DragStartEvent) => {
    setActivePanel(String(active.id));
    const rect = active.rect.current.initial;
    setActivePanelSize(rect ? { width: rect.width, height: rect.height } : null);
  };

  const cancelPanelDrag = () => {
    setActivePanel(null);
    setActivePanelSize(null);
  };

  const resizePanel = (key: string, axis: "width" | "height", delta: -1 | 1) => {
    const current = effectiveLayout.sizes[key] ?? defaultStatsPanelSize(key);
    const nextValue = Math.max(1, Math.min(2, current[axis] + delta)) as 1 | 2;
    saveLayout({
      ...effectiveLayout,
      sizes: { ...effectiveLayout.sizes, [key]: { ...current, [axis]: nextValue } },
    });
  };

  const setTone = (key: string, tone: StatTone) => {
    saveLayout({
      ...effectiveLayout,
      tones: { ...effectiveLayout.tones, [key]: tone },
    });
  };

  const renderPanel = (key: string, preview = false) => {
    if (key === "overview") {
      return (
        <OverviewPanel
          key={key}
          stats={stats}
          loading={loading}
          error={error}
          onRetry={onRetry}
          editMode={editMode && !preview}
          tone={effectiveLayout.tones.overview ?? "neutral"}
          kpiTones={effectiveLayout.tones}
          onToneChange={setTone}
          kpiOrder={effectiveLayout.overviewOrder}
          onKpiOrderChange={(overviewOrder) => saveLayout({ ...effectiveLayout, overviewOrder })}
        />
      );
    }
    const definition = definitionByKey.get(key);
    if (!definition) return null;
    return (
      <Distribution
        key={key}
        title={definition.title}
        rows={definition.rows}
        allowGlobe={definition.allowGlobe === true}
        chartType={effectiveLayout.charts[key] ?? definition.defaultChart}
        tone={effectiveLayout.tones[key] ?? "neutral"}
        onChartTypeChange={(chartType) =>
          saveLayout({
            ...effectiveLayout,
            charts: { ...effectiveLayout.charts, [key]: chartType },
          })
        }
      />
    );
  };

  return (
    <div className="@container space-y-5">
      {editMode && (
        <div className="bg-muted/30 flex flex-wrap items-center justify-between gap-3 rounded-lg border p-3">
          <p className="text-muted-foreground min-w-0 flex-1 text-pretty text-sm" role="status">
            {t("statisticsEditModeHint")}
          </p>
          <Button
            variant="outline"
            size="sm"
            onClick={() => saveLayout(sanitizeStatsLayout(null, availablePanelKeys))}
          >
            <ArrowCounterClockwiseIcon aria-hidden="true" />
            {t("resetStatisticsLayout")}
          </Button>
        </div>
      )}
      <DndContext
        sensors={sensors}
        collisionDetection={closestCenter}
        onDragEnd={onPanelDragEnd}
        onDragStart={onPanelDragStart}
        onDragCancel={cancelPanelDrag}
      >
        <SortableContext items={renderedKeys} strategy={sizePreservingRectSortingStrategy}>
          <div className="grid items-start gap-4 @3xl:grid-cols-2">
            {renderedKeys.map((key) => (
              <SortablePanel
                key={key}
                id={key}
                editMode={editMode}
                hidden={effectiveLayout.hidden.includes(key)}
                width={effectiveLayout.sizes[key]?.width ?? defaultStatsPanelSize(key).width}
                height={effectiveLayout.sizes[key]?.height ?? defaultStatsPanelSize(key).height}
                label={panelTitle(key, labels, t)}
                tone={effectiveLayout.tones[key] ?? "neutral"}
                onToneChange={(tone) => setTone(key, tone)}
                onResize={(axis, delta) => resizePanel(key, axis, delta)}
                onToggleVisibility={() => togglePanel(key)}
              >
                {renderPanel(key)}
              </SortablePanel>
            ))}
          </div>
        </SortableContext>
        <DragOverlay dropAnimation={reducedDragMotion ? null : dragOverlayDropAnimation}>
          {activePanel && (
            <div
              inert
              aria-hidden="true"
              className="bg-background overflow-hidden rounded-lg shadow-lg outline-2 outline-primary"
              style={activePanelSize ?? undefined}
            >
              {renderPanel(activePanel, true)}
            </div>
          )}
        </DragOverlay>
      </DndContext>
    </div>
  );
}

function SortablePanel({
  id,
  editMode,
  hidden,
  width,
  height,
  label,
  tone,
  onToneChange,
  onResize,
  onToggleVisibility,
  children,
}: {
  id: string;
  editMode: boolean;
  hidden: boolean;
  width: 1 | 2;
  height: 1 | 2;
  label: string;
  tone: StatTone;
  onToneChange: (tone: StatTone) => void;
  onResize: (axis: "width" | "height", delta: -1 | 1) => void;
  onToggleVisibility: () => void;
  children: React.ReactNode;
}) {
  const { t } = useLocale();
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({
    id,
    disabled: !editMode,
  });
  return (
    <div
      ref={setNodeRef}
      data-drop-placeholder={isDragging || undefined}
      style={{ transform: CSS.Transform.toString(transform), transition }}
      className={cn(
        "relative flex min-w-0 flex-col motion-reduce:transition-none!",
        width === 2 && "@3xl:col-span-2",
        height === 2 && "min-h-[38rem]",
        editMode && "rounded-lg outline outline-1 outline-dashed outline-border",
        hidden && "opacity-60",
        isDragging && "[&>*]:opacity-0 bg-primary/5 outline-2 outline-dashed outline-primary",
      )}
    >
      {editMode && (
        <div className="bg-muted/30 mb-2 flex flex-wrap items-center gap-1 rounded-control border px-1 py-1">
          <DragHandle
            attributes={attributes}
            listeners={listeners}
            label={t("reorderStatisticsPanelAria", { name: label })}
          />
          <span className="min-w-0 flex-1 truncate px-1 text-xs font-medium">{label}</span>
          <ToneSelect value={tone} label={label} onChange={onToneChange} />
          <IconButton
            label={hidden ? t("showStatisticsPanel") : t("hideStatisticsPanel")}
            variant="ghost"
            size="icon-sm"
            onClick={onToggleVisibility}
          >
            {hidden ? <EyeIcon aria-hidden="true" /> : <EyeSlashIcon aria-hidden="true" />}
          </IconButton>
          <IconButton
            label={t("decreasePanelWidth")}
            variant="ghost"
            size="icon-sm"
            disabled={width === 1}
            onClick={() => onResize("width", -1)}
          >
            <ArrowLeftIcon aria-hidden="true" />
          </IconButton>
          <IconButton
            label={t("increasePanelWidth")}
            variant="ghost"
            size="icon-sm"
            disabled={width === 2}
            onClick={() => onResize("width", 1)}
          >
            <ArrowRightIcon aria-hidden="true" />
          </IconButton>
          <IconButton
            label={t("decreasePanelHeight")}
            variant="ghost"
            size="icon-sm"
            disabled={height === 1}
            onClick={() => onResize("height", -1)}
          >
            <ArrowUpIcon aria-hidden="true" />
          </IconButton>
          <IconButton
            label={t("increasePanelHeight")}
            variant="ghost"
            size="icon-sm"
            disabled={height === 2}
            onClick={() => onResize("height", 1)}
          >
            <ArrowDownIcon aria-hidden="true" />
          </IconButton>
        </div>
      )}
      {children}
    </div>
  );
}

function ToneSelect({
  value,
  label,
  onChange,
}: {
  value: StatTone;
  label: string;
  onChange: (tone: StatTone) => void;
}) {
  const { t } = useLocale();
  const toneLabels: Record<StatTone, MessageKey> = {
    neutral: "statisticsColorNeutral",
    success: "statisticsColorSuccess",
    danger: "statisticsColorDanger",
    warning: "statisticsColorWarning",
    info: "statisticsColorInfo",
  };
  const dotClass: Record<StatTone, string> = {
    neutral: "bg-muted-foreground",
    success: "bg-success",
    danger: "bg-destructive",
    warning: "bg-warning",
    info: "bg-info",
  };
  return (
    <Select value={value} onValueChange={(next) => onChange(next as StatTone)}>
      <SelectTrigger
        size="sm"
        className="h-7 w-9 gap-0 px-1.5"
        aria-label={t("statisticsColorFor", { name: label })}
      >
        <span className={cn("size-3 rounded-full", dotClass[value])} aria-hidden="true" />
        <SelectValue className="sr-only" />
      </SelectTrigger>
      <SelectContent align="end">
        {STAT_TONES.map((tone) => (
          <SelectItem key={tone} value={tone}>
            <span className="flex items-center gap-2">
              <span className={cn("size-3 rounded-full", dotClass[tone])} aria-hidden="true" />
              {t(toneLabels[tone])}
            </span>
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}

function buildDistributionDefinitions(
  stats: ApplicationStats | null,
  language: "en" | "es" | "gl",
  t: Translate,
): DistributionDefinition[] {
  if (!stats) return [];
  const hasPanel = (key: string) => stats.panel_keys?.includes(key) === true;
  const dateLabel = (bucket: string) =>
    formatEventDate(`${bucket}T00:00:00Z`, language, "dayMonth", "UTC");
  const definitions: DistributionDefinition[] = [];
  if (stats.shirt_sizes_confirmed) {
    definitions.push({
      key: "shirt-sizes",
      title: t("shirtSizeDistribution"),
      defaultChart: "bar",
      rows: stats.shirt_sizes_confirmed.map((row) => ({ label: row.value, n: row.n })),
    });
  }
  if (stats.food_intolerances_confirmed) {
    definitions.push({
      key: "food-intolerances",
      title: t("dietaryDistribution"),
      defaultChart: "bar",
      rows: stats.food_intolerances_confirmed.map((row) => ({
        label: pickText(row.label, language),
        n: row.n,
      })),
    });
  }
  const series = stats.time_series;
  if (series?.submissions_by_day !== undefined || hasPanel("applications-over-time")) {
    definitions.push({
      key: "applications-over-time",
      title: t("applicationsOverTime"),
      defaultChart: "line",
      rows: cumulativeDailyRows(series?.submissions_by_day ?? [], dateLabel),
    });
  }
  if (series?.confirmations_by_day !== undefined || hasPanel("confirmations-over-time")) {
    definitions.push({
      key: "confirmations-over-time",
      title: t("confirmationsOverTime"),
      defaultChart: "line",
      rows: cumulativeDailyRows(series?.confirmations_by_day ?? [], dateLabel),
    });
  }
  if (series?.submissions_by_hour_of_day !== undefined || hasPanel("applications-by-hour")) {
    definitions.push({
      key: "applications-by-hour",
      title: t("submissionsByHour"),
      defaultChart: "line",
      rows: (series?.submissions_by_hour_of_day ?? []).map((row) => ({
        label: String(row.hour).padStart(2, "0"),
        n: row.n,
      })),
    });
  }
  if (series?.submissions_by_day_of_week !== undefined || hasPanel("applications-by-day-of-week")) {
    definitions.push({
      key: "applications-by-day-of-week",
      title: t("submissionsByDay"),
      defaultChart: "line",
      rows: (series?.submissions_by_day_of_week ?? []).map((row) => ({
        label: formatEventDate(Date.UTC(2024, 0, 7 + row.dow), language, "weekday", "UTC"),
        n: row.n,
      })),
    });
  }
  for (const distribution of stats.field_distributions ?? []) {
    const key = `field:${distribution.field.key.toLowerCase()}`;
    const labels = new Map(
      distribution.field.options.map((option) => [option.value, pickText(option.label, language)]),
    );
    definitions.push({
      key,
      title: distribution.field.statistics?.label
        ? pickText(distribution.field.statistics.label, language)
        : distribution.field.statistics?.transformation === "age"
          ? t("ageDistribution")
          : distribution.field.statistics?.transformation === "study_level"
            ? t("studyLevelDistribution")
            : pickText(distribution.field.label, language),
      defaultChart:
        distribution.field.statistics?.visualization ??
        defaultStatsChartType(key, distribution.field.kind),
      allowGlobe: distribution.field.kind === "city",
      rows: distribution.buckets.map((bucket) => ({
        label: statisticsBucketLabel(
          bucket.value,
          distribution.field.statistics?.transformation,
          labels.get(bucket.value),
          t,
        ),
        n: bucket.n,
      })),
    });
  }
  return definitions;
}

function statisticsBucketLabel(
  value: string,
  transformation: "none" | "age" | "study_level" | undefined,
  optionLabel: string | undefined,
  t: Translate,
): string {
  if (optionLabel) return optionLabel;
  if (value === "total") return t("statisticsTotal");
  if (value === "average") return t("statisticsAverage");
  if (value === "true") return t("booleanYes");
  if (value === "false") return t("booleanNo");
  if (transformation === "age") return t("ageYearsLabel", { value });
  if (transformation === "study_level") {
    const labels: Record<string, MessageKey> = {
      final_year: "studyLevelFinalYear",
      year_3: "studyLevelThirdYear",
      year_2: "studyLevelSecondYear",
      year_1: "studyLevelFirstYear",
      other: "studyLevelOther",
    };
    return labels[value] ? t(labels[value]) : value;
  }
  return value;
}

function OverviewPanel({
  stats,
  loading,
  error,
  onRetry,
  editMode,
  tone,
  kpiTones,
  onToneChange,
  kpiOrder,
  onKpiOrderChange,
}: {
  stats: ApplicationStats | null;
  loading: boolean;
  error: string | null;
  onRetry: () => void;
  editMode: boolean;
  tone: StatTone;
  kpiTones: Record<string, StatTone>;
  onToneChange: (key: string, tone: StatTone) => void;
  kpiOrder: string[];
  onKpiOrderChange: (order: string[]) => void;
}) {
  const reducedDragMotion = useReducedDragMotion();
  const [activeKpi, setActiveKpi] = useState<string | null>(null);
  const { t } = useLocale();
  const confirmed = stats?.overview?.confirmed;
  const submitted =
    stats?.overview?.submitted ??
    Object.entries(stats?.counts_by_status ?? {}).reduce(
      (total, [status, count]) => total + (status === "draft" ? 0 : count),
      0,
    );
  const overview = stats?.overview;
  const funnel = stats ? applicationFunnel(stats) : null;
  const rate =
    overview?.confirmation_rate != null ? Math.round(overview.confirmation_rate * 100) : null;
  const kpiSensors = useSortableSensors();
  const onKpiDragEnd = (event: DragEndEvent) => {
    if (!event.over || event.active.id === event.over.id) return;
    const from = kpiOrder.indexOf(String(event.active.id));
    const to = kpiOrder.indexOf(String(event.over.id));
    if (from !== -1 && to !== -1) onKpiOrderChange(arrayMove(kpiOrder, from, to));
  };
  const cardAction = (
    key: string,
    label: string,
    defaultTone: StatTone,
    dragHandle?: React.ReactNode,
  ) =>
    editMode ? (
      <div className="flex items-center gap-0.5">
        {dragHandle}
        <ToneSelect
          value={kpiTones[`overview:kpi:${key}`] ?? defaultTone}
          label={label}
          onChange={(next) => onToneChange(`overview:kpi:${key}`, next)}
        />
      </div>
    ) : undefined;
  const cards: Record<string, (dragHandle: React.ReactNode) => React.ReactNode> = {
    submitted: (dragHandle) => (
      <StatCard
        label={t("submittedApplications")}
        value={submitted}
        icon={FileTextIcon}
        tone={kpiTones["overview:kpi:submitted"] ?? DEFAULT_OVERVIEW_TONES.submitted}
        action={cardAction(
          "submitted",
          t("submittedApplications"),
          DEFAULT_OVERVIEW_TONES.submitted,
          dragHandle,
        )}
        className="h-full"
      />
    ),
    review: (dragHandle) => (
      <StatCard
        label={t("funnelInReview")}
        value={funnel?.inReview ?? "—"}
        icon={FileTextIcon}
        tone={kpiTones["overview:kpi:review"] ?? DEFAULT_OVERVIEW_TONES.review}
        action={cardAction(
          "review",
          t("funnelInReview"),
          DEFAULT_OVERVIEW_TONES.review,
          dragHandle,
        )}
        className="h-full"
      />
    ),
    waitlist: (dragHandle) => (
      <StatCard
        label={t("waitlist")}
        value={funnel?.waitlist ?? "—"}
        icon={HourglassIcon}
        tone={kpiTones["overview:kpi:waitlist"] ?? DEFAULT_OVERVIEW_TONES.waitlist}
        action={cardAction("waitlist", t("waitlist"), DEFAULT_OVERVIEW_TONES.waitlist, dragHandle)}
        className="h-full"
      />
    ),
    places: (dragHandle) => (
      <StatCard
        label={t("funnelPlaces")}
        value={
          funnel
            ? funnel.capacity === null
              ? funnel.placesTaken
              : `${funnel.placesTaken} / ${funnel.capacity}`
            : "—"
        }
        hint={
          funnel?.freePlaces != null ? t("funnelFreePlaces", { n: funnel.freePlaces }) : undefined
        }
        icon={UserMinusIcon}
        tone={kpiTones["overview:kpi:places"] ?? DEFAULT_OVERVIEW_TONES.places}
        action={cardAction("places", t("funnelPlaces"), DEFAULT_OVERVIEW_TONES.places, dragHandle)}
        className="h-full"
      />
    ),
    accepted: (dragHandle) => (
      <StatCard
        label={t("acceptedLabel")}
        value={funnel?.acceptedTotal ?? "—"}
        hint={
          funnel && funnel.acceptedUnsent > 0
            ? t("statUnsentCount", { n: funnel.acceptedUnsent })
            : undefined
        }
        icon={SealCheckIcon}
        tone={kpiTones["overview:kpi:accepted"] ?? DEFAULT_OVERVIEW_TONES.accepted}
        action={cardAction(
          "accepted",
          t("acceptedLabel"),
          DEFAULT_OVERVIEW_TONES.accepted,
          dragHandle,
        )}
        className="h-full"
      />
    ),
    confirmed: (dragHandle) => (
      <StatCard
        label={t("confirmed")}
        value={confirmed ?? "—"}
        icon={SealCheckIcon}
        tone={kpiTones["overview:kpi:confirmed"] ?? DEFAULT_OVERVIEW_TONES.confirmed}
        action={cardAction(
          "confirmed",
          t("confirmed"),
          DEFAULT_OVERVIEW_TONES.confirmed,
          dragHandle,
        )}
        className="h-full"
      />
    ),
    rejected: (dragHandle) => (
      <StatCard
        label={t("rejected")}
        value={funnel?.rejectedTotal ?? "—"}
        hint={
          funnel && funnel.rejectedUnsent > 0
            ? t("statUnsentCount", { n: funnel.rejectedUnsent })
            : undefined
        }
        icon={ShieldSlashIcon}
        tone={kpiTones["overview:kpi:rejected"] ?? DEFAULT_OVERVIEW_TONES.rejected}
        action={cardAction("rejected", t("rejected"), DEFAULT_OVERVIEW_TONES.rejected, dragHandle)}
        className="h-full"
      />
    ),
    rate: (dragHandle) => (
      <StatCard
        label={t("confirmationRate")}
        value={rate === null ? "—" : `${rate}%`}
        icon={SealCheckIcon}
        tone={kpiTones["overview:kpi:rate"] ?? DEFAULT_OVERVIEW_TONES.rate}
        action={cardAction("rate", t("confirmationRate"), DEFAULT_OVERVIEW_TONES.rate, dragHandle)}
        className="h-full"
      />
    ),
    declined: (dragHandle) => (
      <StatCard
        label={t("declinedPlaces")}
        value={overview?.declined ?? "—"}
        icon={UserMinusIcon}
        tone={kpiTones["overview:kpi:declined"] ?? DEFAULT_OVERVIEW_TONES.declined}
        action={cardAction(
          "declined",
          t("declinedPlaces"),
          DEFAULT_OVERVIEW_TONES.declined,
          dragHandle,
        )}
        className="h-full"
      />
    ),
    expired: (dragHandle) => (
      <StatCard
        label={t("expiredConfirmations")}
        value={overview?.expired_confirmations ?? "—"}
        icon={TimerIcon}
        tone={kpiTones["overview:kpi:expired"] ?? DEFAULT_OVERVIEW_TONES.expired}
        action={cardAction(
          "expired",
          t("expiredConfirmations"),
          DEFAULT_OVERVIEW_TONES.expired,
          dragHandle,
        )}
        className="h-full"
      />
    ),
    available: (dragHandle) => (
      <StatCard
        label={t("stillAbleToConfirm")}
        value={overview?.still_able_to_confirm ?? "—"}
        icon={HourglassIcon}
        tone={kpiTones["overview:kpi:available"] ?? DEFAULT_OVERVIEW_TONES.available}
        action={cardAction(
          "available",
          t("stillAbleToConfirm"),
          DEFAULT_OVERVIEW_TONES.available,
          dragHandle,
        )}
        className="h-full"
      />
    ),
    time: (dragHandle) => (
      <StatCard
        label={t("averageConfirmationTime")}
        value={hours(
          overview?.average_confirmation_time_hours ?? stats?.time_to_confirm_hours?.avg,
          t,
        )}
        hint={`${t("medianConfirmationTime")}: ${hours(stats?.time_to_confirm_hours?.median, t)}`}
        icon={ClockIcon}
        tone={kpiTones["overview:kpi:time"] ?? DEFAULT_OVERVIEW_TONES.time}
        action={cardAction(
          "time",
          t("averageConfirmationTime"),
          DEFAULT_OVERVIEW_TONES.time,
          dragHandle,
        )}
        className="h-full"
      />
    ),
  };
  return (
    <SectionCard
      title={t("statisticsOverviewPanel")}
      className={cn("@container h-full", statToneSurfaceClass[tone])}
    >
      {loading && !stats ? (
        <div
          className="grid gap-3 @sm:grid-cols-2 @lg:grid-cols-3 @2xl:grid-cols-4"
          role="status"
          aria-label={t("loading")}
        >
          {[
            "submitted",
            "review",
            "waitlist",
            "places",
            "accepted",
            "confirmed",
            "rejected",
            "rate",
            "declined",
            "expired",
            "able",
            "time",
          ].map((key) => (
            <Skeleton key={key} className="h-28 rounded-lg" />
          ))}
        </div>
      ) : error && !stats ? (
        <div className="space-y-3 rounded-lg border border-destructive/30 p-5" role="alert">
          <p className="text-destructive text-pretty text-sm">{error}</p>
          <Button variant="outline" size="sm" onClick={onRetry}>
            {t("retry")}
          </Button>
        </div>
      ) : !stats ? (
        <EmptyState
          title={t("noApplicationStatistics")}
          action={
            <Button variant="outline" size="sm" onClick={onRetry}>
              {t("retry")}
            </Button>
          }
        />
      ) : (
        <DndContext
          sensors={kpiSensors}
          collisionDetection={closestCenter}
          onDragEnd={(event) => {
            setActiveKpi(null);
            onKpiDragEnd(event);
          }}
          onDragStart={({ active }) => setActiveKpi(String(active.id))}
          onDragCancel={() => setActiveKpi(null)}
        >
          <SortableContext items={kpiOrder} strategy={sizePreservingRectSortingStrategy}>
            <div className="grid gap-3 @sm:grid-cols-2 @lg:grid-cols-3 @2xl:grid-cols-4">
              {kpiOrder.map((key) => (
                <SortableOverviewKpi key={key} id={key} label={key}>
                  {(dragHandle) => cards[key]?.(dragHandle)}
                </SortableOverviewKpi>
              ))}
            </div>
          </SortableContext>
          <DragOverlay dropAnimation={reducedDragMotion ? null : dragOverlayDropAnimation}>
            {activeKpi && (
              <div
                inert
                aria-hidden="true"
                className="bg-background rounded-lg shadow-lg outline-2 outline-primary"
              >
                {cards[activeKpi]?.(null)}
              </div>
            )}
          </DragOverlay>
        </DndContext>
      )}
    </SectionCard>
  );
}

function SortableOverviewKpi({
  id,
  label,
  children,
}: {
  id: string;
  label: string;
  children: (dragHandle: React.ReactNode) => React.ReactNode;
}) {
  const { t } = useLocale();
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({
    id,
  });
  return (
    <div
      ref={setNodeRef}
      data-drop-placeholder={isDragging || undefined}
      style={{ transform: CSS.Transform.toString(transform), transition }}
      className={cn(
        "min-w-0 motion-reduce:transition-none!",
        isDragging &&
          "[&>*]:opacity-0 rounded-lg outline-2 outline-dashed outline-primary bg-primary/5",
      )}
    >
      {children(
        <DragHandle
          attributes={attributes}
          listeners={listeners}
          label={t("reorderStatisticsKpiAria", { name: label })}
        />,
      )}
    </div>
  );
}

function hours(value: number | null | undefined, t: Translate): string {
  return value === null || value === undefined
    ? "—"
    : t("hoursShort", { value: Math.round(value) });
}

function Distribution({
  title,
  rows,
  chartType,
  onChartTypeChange,
  tone,
  allowGlobe,
}: {
  title: string;
  rows: StatsChartDatum[];
  chartType: StatsChartType;
  onChartTypeChange: (chartType: StatsChartType) => void;
  tone: StatTone;
  allowGlobe: boolean;
}) {
  return (
    <ChartCard
      title={title}
      rows={rows}
      chartType={chartType}
      onChartTypeChange={onChartTypeChange}
      tone={tone}
      allowGlobe={allowGlobe}
    />
  );
}
