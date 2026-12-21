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

// Loading placeholders (docs/design-web.md § "Stable page height"). Every box takes its height from
// the constant the real component uses, so a placeholder cannot drift from the layout it stands
// for; the bar inside a box is decorative.

const keys = (prefix: string, count: number) =>
  Array.from({ length: count }, (_, index) => `${prefix}-${index}`);

/**
 * The one owner of a placeholder's announcement and delay: a polite busy
 * region, one spoken "loading", and a fade-in after 300 ms so a fast load
 * never flashes. Opacity keeps the layout, so the delay costs no height.
 */
export function SkeletonRegion({
  delayed = true,
  className,
  children,
}: {
  delayed?: boolean;
  className?: string;
  children: React.ReactNode;
}) {
  const { t } = useLocale();
  return (
    <div role="status" aria-busy="true" className={cn(delayed && "loading-delayed", className)}>
      <span className="sr-only">{t("loading")}</span>
      <div aria-hidden="true" className="space-y-(--page-section-gap)">
        {children}
      </div>
    </div>
  );
}

/** A section title line, as `PageSection` draws it (`title={false}` for a section with none). */
export function SkeletonSection({
  title = true,
  prominent = false,
  children,
}: {
  title?: boolean;
  /** The ruled heading of `PageSection prominent`. */
  prominent?: boolean;
  children?: React.ReactNode;
}) {
  return (
    <div className="space-y-1">
      {title &&
        (prominent ? (
          <div className="mb-2 border-b pb-2">
            <div className={SECTION_TITLE_ROW}>
              <Skeleton className="h-5 w-40" />
            </div>
          </div>
        ) : (
          <div className="type-meta">
            <Skeleton className="h-[1lh] w-28" />
          </div>
        ))}
      {children}
    </div>
  );
}

/**
 * Rows as `PageRow` lays them out; `meta` adds the line under the title,
 * `trailing` the button a row ends with, `framed` the hairlines above and
 * below that a standalone list draws.
 */
export function SkeletonRows({
  rows = 3,
  meta = false,
  compact = false,
  leading,
  trailing = false,
  framed = false,
  className,
}: {
  rows?: number;
  meta?: boolean;
  compact?: boolean;
  leading?: "avatar" | "icon";
  trailing?: boolean;
  framed?: boolean;
  className?: string;
}) {
  return (
    <div
      className={cn("divide-y divide-border/60", framed && "border-y border-border/60", className)}
    >
      {keys("row", rows).map((key) => (
        <div
          key={key}
          className={cn("flex items-center gap-3", compact ? ROW_CLASS.compact : ROW_CLASS.regular)}
        >
          {leading && (
            <Skeleton
              className={cn("shrink-0", leading === "avatar" ? "size-8 rounded-full" : "size-5")}
            />
          )}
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

/** Label and value pairs on `PropertyList`'s grid. */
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

/** A label above a control, as the settings forms stack them. */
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

/** A title row (and optionally the back link above it), as `PageHeader` reserves them. */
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

/** A record page: header, then the main column beside the properties panel (`RecordLayout`). */
export function SkeletonRecord({
  aside = true,
  sections = 2,
  context = true,
}: {
  aside?: boolean;
  sections?: number;
  context?: boolean;
}) {
  return (
    <PageLayout width="workspace">
      <SkeletonRegion>
        <SkeletonPageHeader context={context} />
        <div
          className={cn(
            "grid gap-(--page-section-gap)",
            aside && "lg:grid-cols-[minmax(0,760px)_360px]",
          )}
        >
          <div className="space-y-(--page-section-gap)">
            {keys("section", sections).map((key) => (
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

/** The search field and filter buttons of `ListToolbar`, at the controls' height. */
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
 * A whole page whose title is not known yet (a route fallback, a redirect):
 * title row, optional toolbar and rows. Pages that know their title draw the
 * real `PageHeader` and put a `SkeletonRegion` under it instead.
 */
export function SkeletonPage({
  width = "content",
  context = false,
  toolbar = true,
  rows = 6,
  meta = true,
}: {
  width?: "content" | "reading" | "workspace";
  context?: boolean;
  toolbar?: boolean;
  rows?: number;
  meta?: boolean;
}) {
  return (
    <PageLayout width={width}>
      <SkeletonRegion>
        <SkeletonPageHeader context={context} />
        {toolbar && <SkeletonToolbar />}
        <SkeletonRows rows={rows} meta={meta} />
      </SkeletonRegion>
    </PageLayout>
  );
}

/** The dashboard figures of `KpiStrip`: label, value and context line per cell. */
export function SkeletonKpiStrip({ items = 5 }: { items?: number }) {
  return (
    <div className={KPI_STRIP}>
      {keys("kpi", items).map((key) => (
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
 * A `ChartPanel` at its default size: the title row, then the plot area. A
 * grid item of its own, so it is hidden from assistive technology directly
 * and the strip beside it makes the one announcement; pass `loading-delayed`
 * to fade in with that region.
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
      <div className="px-4 pb-4">
        <Skeleton style={{ height: CHART_PLOT_HEIGHT }} className="w-full" />
      </div>
    </Surface>
  );
}

/** A project card as the gallery draws it, in the gallery's grid. */
export function SkeletonCardGrid({ cards = 6, className }: { cards?: number; className?: string }) {
  return (
    <div className={className}>
      {keys("card", cards).map((key) => (
        <Surface as="section" key={key} padding="none" className="flex min-w-0 flex-col">
          <div className="type-section-title px-4 pt-4 sm:px-5 sm:pt-5">
            <Skeleton className="h-[1lh] w-3/5" />
          </div>
          <div className="flex-1 space-y-3 p-4 sm:p-5">
            <Skeleton className="aspect-video w-full" />
            <div className="min-h-[2lh] space-y-1 text-sm">
              <Skeleton className="h-4 w-full" />
              <Skeleton className="h-4 w-4/5" />
            </div>
          </div>
          <div className="flex items-center justify-between gap-3 px-4 pb-4 sm:px-5 sm:pb-5">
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

/** An avatar beside a short stack of lines: a person's or a company's identity header. */
export function SkeletonIdentity({
  avatar = "size-16",
  lines = 3,
}: {
  /** The avatar's size classes: pass the real avatar's. */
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

/** A round mark with a caption under it, repeated in a grid by the caller. */
export function SkeletonTile({ avatar }: { avatar: string }) {
  return (
    <div className="flex flex-col items-center gap-2">
      <Skeleton className={cn("rounded-full", avatar)} />
      <Skeleton className="h-3 w-16" />
    </div>
  );
}

/** A table cell's content while its row loads; the cell keeps the real row height (`ROW_CELL`). */
export function SkeletonCell({ meta = false }: { meta?: boolean }) {
  return (
    <>
      <Skeleton className="h-4 w-full max-w-32" />
      {meta && <Skeleton data-row-meta className="mt-1 h-3 w-2/3 max-w-24" />}
    </>
  );
}

/** A name that is still arriving, inside a line of text; a span, so it is valid inside a paragraph. */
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
