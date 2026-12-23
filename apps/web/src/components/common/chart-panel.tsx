"use client";

import { useId } from "react";
import { EmptyLine } from "@/components/common/empty-state";
import { MoreMenu } from "@/components/common/more-menu";
import {
  DropdownMenuCheckboxItem,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSeparator,
} from "@/components/ui/dropdown-menu";
import { Surface } from "@/components/ui/surface";
import { saveBlob } from "@/lib/download";
import { useLocale } from "@/lib/i18n";
import { cn } from "@/lib/utils";

export type PanelTone = "neutral" | "success" | "danger" | "warning" | "info";

const TONE_BORDER: Record<PanelTone, string> = {
  neutral: "",
  success: "border-success/30",
  danger: "border-destructive/30",
  warning: "border-warning/60",
  info: "border-info/30",
};

interface ChartPanelType {
  value: string;
  label: string;
}

export const CHART_TITLE_ROW = "flex h-12 items-center justify-between gap-3 px-(--inset-surface)";
export const CHART_PLOT_HEIGHT = 280;

/**
 * T5 chart pane. The title row has a fixed height so side-by-side panes keep their titles level,
 * with or without the menu (R57).
 */
export function ChartPanel({
  title,
  state,
  tone = "neutral",
  types,
  type,
  onTypeChange,
  onExport,
  series,
  empty,
  className,
  children,
}: {
  title: string;
  state?: React.ReactNode;
  tone?: PanelTone;
  types?: ChartPanelType[];
  type?: string;
  onTypeChange?: (type: string) => void;
  onExport?: () => void;
  /** The keyboard route to the chart's legend. */
  series?: { name: string; shown: boolean; toggle: () => void }[];
  empty?: string | null;
  className?: string;
  children?: React.ReactNode;
}) {
  const { t } = useLocale();
  const titleId = useId();
  const canSwitch = Boolean(types && types.length > 1 && onTypeChange && !empty);
  const canExport = Boolean(onExport && !empty);
  const canFilter = Boolean(series && series.length > 1 && !empty);
  return (
    <Surface
      as="section"
      padding="none"
      aria-labelledby={titleId}
      data-slot="chart-panel"
      className={cn("flex h-full min-w-0 flex-col", TONE_BORDER[tone], className)}
    >
      <div className={CHART_TITLE_ROW}>
        <div className="flex min-w-0 items-center gap-2">
          <h3 id={titleId} className="truncate type-subheading">
            {title}
          </h3>
          {state && <div className="shrink-0">{state}</div>}
        </div>
        {(canSwitch || canExport || canFilter) && (
          <MoreMenu
            variant="ghost"
            size="icon-xs"
            label={t("chartOptionsFor", { title })}
            className="-mr-1"
          >
            {canSwitch && types && (
              <>
                <DropdownMenuLabel>{t("chartType")}</DropdownMenuLabel>
                <DropdownMenuRadioGroup value={type} onValueChange={onTypeChange}>
                  {types.map((option) => (
                    <DropdownMenuRadioItem key={option.value} value={option.value}>
                      {option.label}
                    </DropdownMenuRadioItem>
                  ))}
                </DropdownMenuRadioGroup>
              </>
            )}
            {canFilter && series && (
              <>
                {canSwitch && <DropdownMenuSeparator />}
                <DropdownMenuLabel>{t("chartSeries")}</DropdownMenuLabel>
                {series.map((entry) => (
                  <DropdownMenuCheckboxItem
                    key={entry.name}
                    checked={entry.shown}
                    onSelect={(event) => event.preventDefault()}
                    onCheckedChange={entry.toggle}
                  >
                    {entry.name}
                  </DropdownMenuCheckboxItem>
                ))}
              </>
            )}
            {(canSwitch || canFilter) && canExport && <DropdownMenuSeparator />}
            {canExport && <DropdownMenuItem onSelect={onExport}>{t("exportCsv")}</DropdownMenuItem>}
          </MoreMenu>
        )}
      </div>
      {empty ? (
        <div className="flex flex-1 items-center justify-center">
          <EmptyLine>{empty}</EmptyLine>
        </div>
      ) : (
        <div className="min-w-0 flex-1 px-(--inset-surface) pb-(--inset-surface)">{children}</div>
      )}
    </Surface>
  );
}

export function downloadChartCsv(
  title: string,
  rows: { label: string; n: number; series?: string }[],
) {
  const quote = (value: string | number) => `"${String(value).replaceAll('"', '""')}"`;
  const withSeries = rows.some((row) => row.series);
  const lines = rows.map((row) =>
    [...(withSeries ? [row.series ?? ""] : []), row.label, row.n].map(quote).join(","),
  );
  saveBlob(
    new Blob([`\uFEFF${lines.join("\n")}\n`], { type: "text/csv;charset=utf-8" }),
    `${title.replace(/[\\/:*?"<>|]+/g, "-")}.csv`,
  );
}
