"use client";

import { DotsThreeIcon } from "@phosphor-icons/react/dist/csr/DotsThree";
import { useId } from "react";
import { IconButton } from "@/components/common/icon-button";
import {
  DropdownMenu,
  DropdownMenuCheckboxItem,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Surface } from "@/components/ui/surface";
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

export interface ChartPanelType {
  value: string;
  label: string;
}

/** Shared with `SkeletonChartPanel`; the plot height is the chart's default. */
export const CHART_TITLE_ROW = "flex h-12 items-center justify-between gap-3 px-4";
export const CHART_PLOT_HEIGHT = 280;

/**
 * T5 chart pane: a 14 px title, an optional state beside it, and one `⋯` menu
 * holding the chart type and the export. With `empty` the pane shrinks to one
 * line instead of drawing an empty chart. The title row has a fixed height so
 * panes side by side keep their titles level, with or without the menu (R57).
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
  /** The representations this chart offers; the menu shows them when there are two or more. */
  types?: ChartPanelType[];
  type?: string;
  onTypeChange?: (type: string) => void;
  onExport?: () => void;
  /** Series the reader can show or hide: the keyboard route to the chart's legend. */
  series?: { name: string; shown: boolean; toggle: () => void }[];
  /** The one line shown in place of the chart when there is nothing to plot. */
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
          <h3 id={titleId} className="truncate text-sm leading-5 font-semibold">
            {title}
          </h3>
          {state && <div className="shrink-0">{state}</div>}
        </div>
        {(canSwitch || canExport || canFilter) && (
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <IconButton
                variant="ghost"
                size="icon-xs"
                label={t("chartOptionsFor", { title })}
                className="-mr-1"
              >
                <DotsThreeIcon aria-hidden="true" weight="bold" />
              </IconButton>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end">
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
              {canExport && (
                <DropdownMenuItem onSelect={onExport}>{t("exportCsv")}</DropdownMenuItem>
              )}
            </DropdownMenuContent>
          </DropdownMenu>
        )}
      </div>
      {empty ? (
        <p className="text-muted-foreground -mt-2 px-4 pb-3 text-sm">{empty}</p>
      ) : (
        <div className="min-w-0 flex-1 px-4 pb-4">{children}</div>
      )}
    </Surface>
  );
}

/** Downloads `rows` as a two-column CSV named after the chart. */
export function downloadChartCsv(
  title: string,
  rows: { label: string; n: number; series?: string }[],
) {
  const quote = (value: string | number) => `"${String(value).replaceAll('"', '""')}"`;
  const withSeries = rows.some((row) => row.series);
  const lines = rows.map((row) =>
    [...(withSeries ? [row.series ?? ""] : []), row.label, row.n].map(quote).join(","),
  );
  const blob = new Blob([`\uFEFF${lines.join("\n")}\n`], { type: "text/csv;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = `${title.replace(/[\\/:*?"<>|]+/g, "-")}.csv`;
  link.click();
  URL.revokeObjectURL(url);
}
