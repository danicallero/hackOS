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
import { EyeIcon } from "@phosphor-icons/react/dist/csr/Eye";
import { EyeSlashIcon } from "@phosphor-icons/react/dist/csr/EyeSlash";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { PanelTone as StatTone } from "@/components/common/chart-panel";
import {
  DragHandle,
  dragOverlayDropAnimation,
  useReducedDragMotion,
} from "@/components/common/drag-handle";
import { EmptyState } from "@/components/common/empty-state";
import { IconButton } from "@/components/common/icon-button";
import { KpiStrip } from "@/components/common/kpi-strip";
import { LoadFailure } from "@/components/common/load-failure";
import { CountFacts, KeyFacts } from "@/components/common/record-layout";
import {
  SkeletonChartPanel,
  SkeletonKpiStrip,
  SkeletonRegion,
} from "@/components/common/skeletons";
import { useSortableSensors } from "@/components/common/use-sortable-sensors";
import { Button } from "@/components/ui/button";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { formatEventDate } from "@/lib/datetime";
import { type MessageKey, pickText, type Translate, useLocale } from "@/lib/i18n";
import { uiPrefsApi } from "@/lib/logistics";
import { showErrorToast } from "@/lib/toast";
import { cn } from "@/lib/utils";
import { ChartCard, chartEmptyReason, NoDataYet } from "./chart-card";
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
  allowGlobe?: boolean;
}

const STAT_TONES: StatTone[] = ["neutral", "success", "danger", "warning", "info"];

// H27: sorting never changes a panel's saved dimensions.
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
    // localStorage can be blocked or full; the account preference is authoritative.
  }
}

function storedLayouts(prefs: Record<string, unknown>): Record<string, unknown> {
  const store = prefs.applicationStatsLayouts;
  return store && typeof store === "object" ? (store as Record<string, unknown>) : {};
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
  const layoutSaves = useRef(Promise.resolve());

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
        const remote = storedLayouts(prefs)[resolvedLayoutKey] ?? prefs.applicationStatsPanels;
        if (remote) {
          rawLayouts.current[resolvedLayoutKey] = remote;
          const next = sanitizeStatsLayout(remote, availablePanelKeysRef.current);
          setLayout(next);
          writeLocalLayout(resolvedLayoutKey, next);
        }
      })
      .catch(() => {
        // Offline: the local layout already applied stays.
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
      // The preference holds every form's layout, so merge into a fresh read.
      layoutSaves.current = layoutSaves.current
        .then(async () => {
          const prefs = await uiPrefsApi.get();
          await uiPrefsApi.set("applicationStatsLayouts", {
            ...storedLayouts(prefs),
            [resolvedLayoutKey]: next,
          });
        })
        .catch((err) => {
          showErrorToast(err, t("couldNotSavePreference"));
        });
    },
    [resolvedLayoutKey, t],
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
  const gridKeys = effectiveLayout.order.filter(
    (key) => key !== "overview" && availablePanelKeys.includes(key),
  );
  const visibleKeys = gridKeys.filter((key) => !effectiveLayout.hidden.includes(key));
  const isEmptyPanel = (key: string) => {
    const definition = definitionByKey.get(key);
    return (
      !definition ||
      chartEmptyReason(definition.rows, effectiveLayout.charts[key] ?? definition.defaultChart) !==
        null
    );
  };
  const renderedKeys = editMode ? gridKeys : visibleKeys.filter((key) => !isEmptyPanel(key));
  const hasEmptyPanels = !editMode && visibleKeys.some(isEmptyPanel);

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

  const renderPanel = (key: string) => {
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
    <div className="@container space-y-(--page-section-gap)">
      <FunnelKpis stats={stats} loading={loading} error={error} onRetry={onRetry} />
      {editMode && (
        <div className="bg-muted/30 flex flex-wrap items-center justify-between gap-3 rounded-surface border p-3">
          <p className="text-muted-foreground min-w-0 flex-1 text-pretty text-sm" role="status">
            {t("statisticsEditModeHint")}
          </p>
          <Button
            variant="outline"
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
          <div className="grid items-start gap-4 empty:hidden @3xl:grid-cols-2">
            {loading && !stats && (
              <>
                <SkeletonChartPanel className="loading-delayed" />
                <SkeletonChartPanel className="loading-delayed" />
              </>
            )}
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
              className="bg-background overflow-hidden rounded-surface shadow-overlay outline-2 outline-primary"
              style={activePanelSize ?? undefined}
            >
              {renderPanel(activePanel)}
            </div>
          )}
        </DragOverlay>
      </DndContext>
      {hasEmptyPanels && <NoDataYet />}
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
        editMode && "rounded-surface outline outline-1 outline-dashed outline-border",
        hidden && "opacity-60",
        isDragging && "[&>*]:opacity-0 bg-primary/5 outline-2 outline-dashed outline-primary",
      )}
    >
      {editMode && (
        <div className="bg-muted/30 mb-2 flex flex-wrap items-center gap-1 rounded-control px-1 py-1">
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
            onClick={onToggleVisibility}
          >
            {hidden ? <EyeIcon aria-hidden="true" /> : <EyeSlashIcon aria-hidden="true" />}
          </IconButton>
          <IconButton
            label={t("decreasePanelWidth")}
            variant="ghost"
            disabled={width === 1}
            onClick={() => onResize("width", -1)}
          >
            <ArrowLeftIcon aria-hidden="true" />
          </IconButton>
          <IconButton
            label={t("increasePanelWidth")}
            variant="ghost"
            disabled={width === 2}
            onClick={() => onResize("width", 1)}
          >
            <ArrowRightIcon aria-hidden="true" />
          </IconButton>
          <IconButton
            label={t("decreasePanelHeight")}
            variant="ghost"
            disabled={height === 1}
            onClick={() => onResize("height", -1)}
          >
            <ArrowUpIcon aria-hidden="true" />
          </IconButton>
          <IconButton
            label={t("increasePanelHeight")}
            variant="ghost"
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
        className="w-9 gap-0 px-1.5"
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

/** H27 */
function FunnelKpis({
  stats,
  loading,
  error,
  onRetry,
}: {
  stats: ApplicationStats | null;
  loading: boolean;
  error: string | null;
  onRetry: () => void;
}) {
  const { t } = useLocale();
  if (loading && !stats)
    return (
      <SkeletonRegion>
        <SkeletonKpiStrip />
      </SkeletonRegion>
    );
  if (!stats)
    return error ? (
      <LoadFailure title={t("couldNotLoadStatistics")} error={error} onRetry={onRetry} />
    ) : (
      <EmptyState
        art="chart"
        title={t("noApplicationStatistics")}
        action={
          <Button variant="outline" onClick={onRetry}>
            {t("retry")}
          </Button>
        }
      />
    );
  const f = applicationFunnel(stats);
  const overview = stats.overview;
  const rate = overview?.confirmation_rate;
  const averageHours =
    overview?.average_confirmation_time_hours ?? stats.time_to_confirm_hours?.avg ?? null;
  const details = [
    rate != null ? `${t("confirmationRate")} ${Math.round(rate * 100)}%` : null,
    averageHours != null
      ? `${t("averageConfirmationTime")} ${t("hoursShort", { value: Math.round(averageHours) })}`
      : null,
  ].filter((part): part is string => part !== null);
  return (
    <div className="space-y-2">
      <KpiStrip
        label={t("statisticsOverviewPanel")}
        items={[
          { id: "submitted", label: t("funnelSubmitted"), value: f.total },
          { id: "review", label: t("funnelInReview"), value: f.inReview },
          {
            id: "accepted",
            label: t("funnelAccepted"),
            value: f.acceptedTotal,
            context: f.acceptedSent > 0 ? t("funnelUnanswered", { count: f.acceptedSent }) : null,
          },
          { id: "confirmed", label: t("funnelConfirmed"), value: f.confirmed },
          {
            id: "places",
            label: t("funnelPlacesShort"),
            value:
              f.capacity === null ? (
                f.placesTaken
              ) : (
                <>
                  {f.placesTaken}
                  <span className="text-muted-foreground font-normal"> / {f.capacity}</span>
                </>
              ),
            meter: f.capacity ? f.placesTaken / f.capacity : undefined,
          },
        ]}
      />
      <CountFacts
        items={[
          { label: t("funnelRejected"), count: f.rejectedTotal },
          { label: t("funnelDroppedOut"), count: f.declined + f.leftWaitlist + f.expired },
          { label: t("waitlist"), count: f.waitlist },
        ]}
      />
      {details.length > 0 && (
        <KeyFacts>
          {details.map((detail) => (
            <span key={detail}>{detail}</span>
          ))}
        </KeyFacts>
      )}
    </div>
  );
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
