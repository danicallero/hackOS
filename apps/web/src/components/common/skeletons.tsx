import { PageLayout } from "@/components/common/page-layout";
import { ROW_CLASS, SECTION_TITLE_ROW } from "@/components/common/page-section";
import { PROPERTY_ROW } from "@/components/common/property-list";
import { Skeleton } from "@/components/ui/skeleton";
import { useLocale } from "@/lib/i18n";
import { cn } from "@/lib/utils";

// Loading placeholders (docs/DESIGN.md §4b "Stable page height"). Every box takes its height from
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

/** A section title line, as `PageSection` draws it. */
export function SkeletonSection({
  title = true,
  children,
}: {
  title?: boolean;
  children?: React.ReactNode;
}) {
  return (
    <div className="space-y-1">
      {title && (
        <div className={SECTION_TITLE_ROW}>
          <Skeleton className="h-4 w-28" />
        </div>
      )}
      {children}
    </div>
  );
}

/** Rows as `PageRow` lays them out; `meta` adds the line under the title. */
export function SkeletonRows({
  rows = 3,
  meta = false,
  compact = false,
  leading,
  className,
}: {
  rows?: number;
  meta?: boolean;
  compact?: boolean;
  leading?: "avatar" | "icon";
  className?: string;
}) {
  return (
    <div className={cn("divide-y divide-border/60", className)}>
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
          <div className="min-w-0 flex-1 space-y-1.5">
            <Skeleton className="h-4 w-1/2" />
            {meta && <Skeleton className="h-3 w-3/4" />}
          </div>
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
        <div key={key} className="space-y-1.5">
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
