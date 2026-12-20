"use client";

import type { Icon as PhosphorIcon } from "@phosphor-icons/react";
import { ArrowsOutSimpleIcon } from "@phosphor-icons/react/dist/csr/ArrowsOutSimple";
import { ChartBarIcon } from "@phosphor-icons/react/dist/csr/ChartBar";
import { ChartLineIcon } from "@phosphor-icons/react/dist/csr/ChartLine";
import { ChartPieIcon } from "@phosphor-icons/react/dist/csr/ChartPie";
import { GlobeHemisphereWestIcon } from "@phosphor-icons/react/dist/csr/GlobeHemisphereWest";
import { useState } from "react";
import { EmptyState } from "@/components/common/empty-state";
import { IconButton } from "@/components/common/icon-button";
import { Modal } from "@/components/common/modal";
import { SectionCard } from "@/components/common/section-card";
import { type StatTone, statToneSurfaceClass } from "@/components/common/stat-card";
import { type MessageKey, useLocale } from "@/lib/i18n";
import { cn } from "@/lib/utils";
import { CityGlobe } from "./city-globe";
import { StatsChart, type StatsChartDatum, type StatsChartType } from "./stats-chart";

const FULLSCREEN_CHART_HEIGHT = "clamp(320px, calc(100dvh - 12rem), 900px)";

const CHART_TYPES: { type: StatsChartType; icon: PhosphorIcon; label: MessageKey }[] = [
  { type: "bar", icon: ChartBarIcon, label: "chartTypeBar" },
  { type: "pie", icon: ChartPieIcon, label: "chartTypePie" },
  { type: "line", icon: ChartLineIcon, label: "chartTypeLine" },
  { type: "globe", icon: GlobeHemisphereWestIcon, label: "chartTypeGlobe" },
];

function ChartTypeSwitch({
  title,
  value,
  onChange,
  allowGlobe,
}: {
  title: string;
  value: StatsChartType;
  onChange: (chartType: StatsChartType) => void;
  allowGlobe: boolean;
}) {
  const { t } = useLocale();
  return (
    <fieldset className="bg-muted flex shrink-0 gap-0.5 rounded-lg p-0.5">
      <legend className="sr-only">{t("selectChartTypeFor", { title })}</legend>
      {CHART_TYPES.filter((item) => item.type !== "globe" || allowGlobe).map((item) => (
        <IconButton
          key={item.type}
          label={t(item.label)}
          variant="ghost"
          size="icon-sm"
          className={cn(value === item.type && "bg-background shadow-xs")}
          aria-pressed={value === item.type}
          onClick={() => onChange(item.type)}
        >
          <item.icon aria-hidden="true" />
        </IconButton>
      ))}
    </fieldset>
  );
}

/**
 * H27: every statistics chart (before, during, after) is a card whose chart can
 * be opened full screen — the same view the meal detail already offers — so
 * organizers can project or inspect it. When `onChartTypeChange` is given the
 * viewer can switch bar/pie/line in the card and in the full-screen view;
 * city answers (`allowGlobe`) can also be shown on a globe.
 */
export function ChartCard({
  title,
  rows,
  chartType,
  onChartTypeChange,
  tone = "neutral",
  icon,
  state,
  className,
  allowGlobe = false,
}: {
  title: string;
  rows: StatsChartDatum[];
  chartType: StatsChartType;
  onChartTypeChange?: (chartType: StatsChartType) => void;
  allowGlobe?: boolean;
  tone?: StatTone;
  icon?: PhosphorIcon;
  state?: React.ReactNode;
  className?: string;
}) {
  const { t } = useLocale();
  const [expanded, setExpanded] = useState(false);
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
  const typeSelect = onChartTypeChange && (
    <ChartTypeSwitch
      title={title}
      value={shownType}
      onChange={onChartTypeChange}
      allowGlobe={allowGlobe}
    />
  );
  return (
    <>
      <SectionCard
        title={title}
        icon={icon}
        state={state}
        className={cn("h-full", statToneSurfaceClass[tone], className)}
        action={
          <div className="flex items-center gap-2">
            {typeSelect}
            <IconButton
              label={t("chartFullscreen", { title })}
              variant="ghost"
              size="icon-sm"
              disabled={rows.length === 0}
              onClick={() => setExpanded(true)}
            >
              <ArrowsOutSimpleIcon aria-hidden="true" />
            </IconButton>
          </div>
        }
      >
        {rows.length === 0 ? (
          <EmptyState inline title={t("noDistributionData")} />
        ) : shownType === "globe" ? (
          <CityGlobe data={rows} title={title} />
        ) : (
          <StatsChart data={plotted} type={shownType} title={title} note={singlesNote} />
        )}
      </SectionCard>
      <Modal
        open={expanded}
        onOpenChange={setExpanded}
        title={title}
        className="h-[calc(100dvh-2rem)] w-[calc(100vw-2rem)] sm:max-w-none"
        headerActions={typeSelect}
      >
        {shownType === "globe" ? (
          <CityGlobe data={rows} title={title} height={FULLSCREEN_CHART_HEIGHT} />
        ) : (
          <StatsChart
            data={plotted}
            type={shownType}
            title={title}
            height={FULLSCREEN_CHART_HEIGHT}
            note={singlesNote}
          />
        )}
      </Modal>
    </>
  );
}
