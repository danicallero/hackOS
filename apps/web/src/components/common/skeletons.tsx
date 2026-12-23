import { CHART_PLOT_HEIGHT, CHART_TITLE_ROW } from "@/components/common/chart-panel";
import {
  KPI_CELL,
  KPI_CONTEXT,
  KPI_LABEL,
  KPI_STRIP,
  KPI_VALUE,
} from "@/components/common/kpi-strip";
import { TOOLBAR_SEARCH } from "@/components/common/list-toolbar";
import { PageLayout } from "@/components/common/page-layout";
import { ROW_CLASS, SECTION_TITLE_ROW } from "@/components/common/page-section";
import { PROPERTY_ROW } from "@/components/common/property-list";
import { Skeleton } from "@/components/ui/skeleton";
import { Surface } from "@/components/ui/surface";
import { useLocale } from "@/lib/i18n";
import { cn } from "@/lib/utils";

// docs/design-web.md § "Stable page height": every box takes its height from the constant the real
// component uses, so placeholders cannot drift.

const keys = (prefix: string, count: number) =>
  Array.from({ length: count }, (_, index) => `${prefix}-${index}`);

/** The 300ms fade-in keeps fast loads from flashing; opacity keeps the layout. */
export function SkeletonRegion({
  className,
  children,
}: {
  className?: string;
  children: React.ReactNode;
}) {
  const { t } = useLocale();
  return (
    <div role="status" aria-busy="true" className={cn("loading-delayed", className)}>
      <span className="sr-only">{t("loading")}</span>
      <div aria-hidden="true" className="space-y-(--space-within-section)">
        {children}
      </div>
    </div>
  );
}

export function SkeletonSection({
  prominent = false,
  children,
}: {
  prominent?: boolean;
  children?: React.ReactNode;
}) {
  return (
    <div className="space-y-1">
      {prominent ? (
        <div className="mb-2 border-b pb-2">
          <div className={SECTION_TITLE_ROW}>
            <Skeleton className="h-5 w-40" />
          </div>
        </div>
      ) : (
        <div className="type-subheading">
          <Skeleton className="h-[1lh] w-28" />
        </div>
      )}
      {children}
    </div>
  );
}

export function SkeletonRows({
  rows = 3,
  meta = false,
  compact = false,
  trailing = false,
  framed = false,
  className,
}: {
  rows?: number;
  meta?: boolean;
  compact?: boolean;
  trailing?: boolean;
  framed?: boolean;
  className?: string;
}) {
  return (
    <div className={cn("divide-y divide-border", framed && "border-y border-border", className)}>
      {keys("row", rows).map((key) => (
        <div
          key={key}
          className={cn("flex items-center gap-3", compact ? ROW_CLASS.compact : ROW_CLASS.regular)}
        >
          <div className="min-w-0 flex-1 space-y-(--space-related)">
            <Skeleton className="h-4 w-1/2" />
            {meta && <Skeleton className="h-3 w-3/4" />}
          </div>
          {trailing && <Skeleton className="h-control w-20 shrink-0" />}
        </div>
      ))}
    </div>
  );
}

export function SkeletonProperties({ rows = 5 }: { rows?: number }) {
  return (
    <div className="grid grid-cols-[fit-content(160px)_minmax(0,1fr)] gap-x-4">
      {keys("property", rows).map((key) => (
        <div key={key} className="col-span-2 grid grid-cols-subgrid items-center">
          <div className={cn("min-w-28", PROPERTY_ROW)}>
            <Skeleton className="h-3.5 w-20" />
          </div>
          <div className={PROPERTY_ROW}>
            <Skeleton className="h-3.5 w-2/3" />
          </div>
        </div>
      ))}
    </div>
  );
}

export function SkeletonForm({ fields = 3 }: { fields?: number }) {
  return (
    <div className="space-y-4">
      {keys("field", fields).map((key) => (
        <div key={key} className="space-y-(--space-related)">
          <Skeleton className="h-4 w-24" />
          <Skeleton className="h-control w-full" />
        </div>
      ))}
    </div>
  );
}

export function SkeletonPageHeader({ context = false }: { context?: boolean }) {
  return (
    <div className="space-y-(--space-within-section)">
      {context && (
        <div className="flex min-h-control items-center">
          <Skeleton className="h-4 w-24" />
        </div>
      )}
      <div className="flex min-h-control items-center md:min-h-control">
        <Skeleton className="h-7 w-56 max-w-full" />
      </div>
    </div>
  );
}

export function SkeletonRecord({ aside = true }: { aside?: boolean }) {
  return (
    <PageLayout width="workspace">
      <SkeletonRegion>
        <SkeletonPageHeader context />
        <div
          className={cn(
            "grid gap-x-(--column-gap) gap-y-(--page-section-gap)",
            aside && "lg:grid-cols-[minmax(0,760px)_360px]",
          )}
        >
          <div className="space-y-(--page-section-gap)">
            {keys("section", 2).map((key) => (
              <SkeletonSection key={key}>
                <SkeletonRows rows={3} meta />
              </SkeletonSection>
            ))}
          </div>
          {aside && <SkeletonProperties />}
        </div>
      </SkeletonRegion>
    </PageLayout>
  );
}

export function SkeletonToolbar({ filters = 1 }: { filters?: number }) {
  return (
    <div className="@container">
      <div className="flex flex-wrap gap-2">
        <Skeleton className={cn("h-control", TOOLBAR_SEARCH)} />
        {keys("filter", filters).map((key) => (
          <Skeleton key={key} className="h-control w-24" />
        ))}
      </div>
    </div>
  );
}

/**
 * For when the title is unknown; pages that know it draw the real `PageHeader` with a
 * `SkeletonRegion`.
 */
export function SkeletonPage() {
  return (
    <PageLayout width="content">
      <SkeletonRegion>
        <SkeletonPageHeader />
        <SkeletonToolbar />
        <SkeletonRows rows={6} meta />
      </SkeletonRegion>
    </PageLayout>
  );
}

export function SkeletonKpiStrip({ figures = 5 }: { figures?: number }) {
  return (
    <div className={KPI_STRIP}>
      {keys("kpi", figures).map((key) => (
        <div key={key} className={KPI_CELL}>
          <div className={cn("flex items-center", KPI_LABEL)}>
            <Skeleton className="h-3.5 w-20" />
          </div>
          <div className={cn("flex items-center", KPI_VALUE)}>
            <Skeleton className="h-6 w-14" />
          </div>
          <div className={KPI_CONTEXT} />
        </div>
      ))}
    </div>
  );
}

/**
 * Hidden from assistive technology so the strip beside it makes the one announcement; pass
 * `loading-delayed` to fade in with it.
 */
export function SkeletonChartPanel({ className }: { className?: string }) {
  return (
    <Surface
      as="section"
      padding="none"
      aria-hidden="true"
      className={cn("flex h-full min-w-0 flex-col", className)}
    >
      <div className={CHART_TITLE_ROW}>
        <Skeleton className="h-4 w-32" />
      </div>
      <div className="px-(--inset-surface) pb-(--inset-surface)">
        <Skeleton style={{ height: CHART_PLOT_HEIGHT }} className="w-full" />
      </div>
    </Surface>
  );
}

export function SkeletonCardGrid({ className }: { className?: string }) {
  return (
    <div className={className}>
      {keys("card", 6).map((key) => (
        <Surface as="section" key={key} padding="none" className="flex min-w-0 flex-col">
          <div className="type-section-title px-(--inset-surface) pt-(--inset-surface)">
            <Skeleton className="h-[1lh] w-3/5" />
          </div>
          <div className="flex-1 space-y-3 p-(--inset-surface)">
            <Skeleton className="aspect-video w-full" />
            <div className="min-h-[2lh] space-y-1 text-sm">
              <Skeleton className="h-4 w-full" />
              <Skeleton className="h-4 w-4/5" />
            </div>
          </div>
          <div className="flex items-center justify-between gap-3 px-(--inset-surface) pb-(--inset-surface)">
            <div className="flex items-center gap-2">
              <Skeleton className="size-7 rounded-full" />
              <Skeleton className="size-7 rounded-full" />
            </div>
            <Skeleton className="h-control w-28" />
          </div>
        </Surface>
      ))}
    </div>
  );
}

export function SkeletonIdentity({
  avatar = "size-16",
  lines = 3,
}: {
  /** Pass the real avatar's size classes. */
  avatar?: string;
  lines?: 2 | 3;
}) {
  return (
    <div className="flex items-start gap-3">
      <Skeleton className={cn("shrink-0 rounded-full", avatar)} />
      <div className="flex-1 space-y-2 pt-1">
        {lines === 3 && <Skeleton className="h-3 w-24" />}
        <Skeleton className="h-7 w-56 max-w-full" />
        <Skeleton className="h-4 w-40 max-w-full" />
      </div>
    </div>
  );
}

export function SkeletonTile({ avatar }: { avatar: string }) {
  return (
    <div className="flex flex-col items-center gap-2">
      <Skeleton className={cn("rounded-full", avatar)} />
      <Skeleton className="h-3 w-16" />
    </div>
  );
}

/** The cell keeps the real row height (`ROW_CELL`). */
export function SkeletonCell({ meta = false }: { meta?: boolean }) {
  return (
    <>
      <Skeleton className="h-4 w-full max-w-32" />
      {meta && <Skeleton data-row-meta className="mt-1 h-3 w-2/3 max-w-24" />}
    </>
  );
}

/** A span, so it is valid inside a paragraph. */
export function SkeletonInline({ className }: { className?: string }) {
  return (
    <span
      data-slot="skeleton"
      aria-hidden="true"
      className={cn(
        "skeleton-shimmer inline-block h-[1lh] w-40 rounded-control bg-accent align-middle",
        className,
      )}
    />
  );
}
