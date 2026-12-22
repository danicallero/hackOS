"use client";

import Link from "next/link";
import { Meter } from "@/components/common/meter";
import { useLocale } from "@/lib/i18n";
import { cn } from "@/lib/utils";

export interface Kpi {
  /** Also the figure's `data-kpi` hook for tests. */
  id: string;
  label: string;
  /** `null` reads "No data", never a bare dash. */
  value: React.ReactNode | null;
  context?: React.ReactNode;
  /** Share of a capacity, 0–1. */
  meter?: number;
  /** docs/ui-standard.md T5 */
  href?: string;
}

export const KPI_STRIP =
  "grid grid-cols-2 gap-y-px border-b sm:flex sm:divide-x [&>*]:min-w-0 sm:[&>*]:flex-1";
export const KPI_CELL = "relative flex flex-col gap-0.5 py-3 pr-4 sm:pl-4 sm:first:pl-0";
export const KPI_LABEL = "min-h-9 sm:min-h-4.5";
export const KPI_VALUE = "h-8";
export const KPI_CONTEXT = "min-h-4.5";

/**
 * T5: draws only the closing hairline because the views above provide the top one. Labels reserve
 * two lines on phones so values stay level (R47, R57).
 */
export function KpiStrip({
  items,
  label,
  className,
}: {
  items: Kpi[];
  label: string;
  className?: string;
}) {
  return (
    <dl aria-label={label} data-slot="kpi-strip" className={cn(KPI_STRIP, className)}>
      {items.map((item) => (
        <div key={item.id} data-kpi={item.id} className={cn(KPI_CELL, item.href && "group")}>
          <dt className={cn("line-clamp-2 type-meta text-pretty", KPI_LABEL)}>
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
          {item.value === null ? <NoData /> : <dd className="type-figure">{item.value}</dd>}
          <dd className={cn("truncate type-meta", KPI_CONTEXT)}>
            {item.meter !== undefined ? (
              <Meter share={item.meter} label={item.label} className="mt-1.5" />
            ) : (
              item.context
            )}
          </dd>
        </div>
      ))}
    </dl>
  );
}

function NoData() {
  const { t } = useLocale();
  return <dd className="text-muted-foreground flex h-8 items-center text-sm">{t("kpiNoData")}</dd>;
}
