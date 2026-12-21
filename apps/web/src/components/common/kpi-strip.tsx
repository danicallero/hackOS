"use client";

import Link from "next/link";
import { useLocale } from "@/lib/i18n";
import { cn } from "@/lib/utils";

export interface Kpi {
  /** Stable key; also the figure's `data-kpi` hook for tests. */
  id: string;
  label: string;
  /** `null` when there is nothing to count yet: it reads "No data", never a bare dash. */
  value: React.ReactNode | null;
  /** One short line under the value: "of 10", "+2 today", or why it is not live. */
  context?: React.ReactNode;
  /** Share of a capacity (0–1), drawn as a thin bar under the value. */
  meter?: number;
  /** The filtered list this figure counts (docs/ui-standard.md T5). */
  href?: string;
}

/** Cell geometry shared with `SkeletonKpiStrip`. */
export const KPI_STRIP =
  "grid grid-cols-2 gap-y-px border-b sm:flex sm:divide-x [&>*]:min-w-0 sm:[&>*]:flex-1";
export const KPI_CELL = "relative flex flex-col gap-0.5 py-3 pr-4 sm:pl-4 sm:first:pl-0";
export const KPI_LABEL = "min-h-10 sm:min-h-5";
export const KPI_VALUE = "h-8";
export const KPI_CONTEXT = "min-h-4";

/**
 * T5 dashboard figures: 3–5 numbers in one band, divided by hairlines, with no
 * boxes or decorative icons. The band opens a dashboard under its views, whose
 * hairline is already its top edge, so it draws only the closing one. Two per row below 640 px, where a label may take
 * two lines and every label reserves them so values stay level (R47, R57).
 */
export function KpiStrip({
  items,
  label,
  className,
}: {
  items: Kpi[];
  /** Names the band for assistive technology. */
  label: string;
  className?: string;
}) {
  return (
    <dl aria-label={label} data-slot="kpi-strip" className={cn(KPI_STRIP, className)}>
      {items.map((item) => (
        <div key={item.id} data-kpi={item.id} className={cn(KPI_CELL, item.href && "group")}>
          <dt
            className={cn(
              "text-muted-foreground line-clamp-2 text-meta leading-5 text-pretty",
              KPI_LABEL,
            )}
          >
            {item.href ? (
              <Link
                href={item.href}
                className="focus-visible:outline-ring rounded-control group-hover:text-foreground group-hover:underline after:absolute after:inset-0 focus-visible:outline-2"
              >
                {item.label}
              </Link>
            ) : (
              item.label
            )}
          </dt>
          {item.value === null ? (
            <NoData />
          ) : (
            <dd className="text-2xl leading-8 font-semibold tabular-nums">{item.value}</dd>
          )}
          <dd className={cn("text-muted-foreground truncate text-xs leading-4", KPI_CONTEXT)}>
            {item.meter !== undefined ? (
              // biome-ignore lint/a11y/useSemanticElements: a native <meter> cannot take the hairline bar's rounded track and fill
              <span
                role="meter"
                aria-label={item.label}
                aria-valuemin={0}
                aria-valuemax={100}
                aria-valuenow={Math.round(meterPercent(item.meter))}
                className="bg-border mt-1.5 block h-1 w-full overflow-hidden rounded-full"
              >
                <span
                  className="bg-primary block h-full rounded-full"
                  style={{ width: `${meterPercent(item.meter)}%` }}
                />
              </span>
            ) : (
              item.context
            )}
          </dd>
        </div>
      ))}
    </dl>
  );
}

const meterPercent = (share: number) => Math.min(100, Math.max(0, share * 100));

function NoData() {
  const { t } = useLocale();
  return <dd className="text-muted-foreground flex h-8 items-center text-sm">{t("kpiNoData")}</dd>;
}
