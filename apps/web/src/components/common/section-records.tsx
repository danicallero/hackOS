"use client";

import { ContextualError } from "@/components/common/contextual-error";
import { Skeleton } from "@/components/ui/skeleton";
import { ApiError } from "@/lib/api";
import { apiErrorText } from "@/lib/api-error-text";
import { useLocale } from "@/lib/i18n";

/** A section's rows while loading, failed, empty or listed; Retry only when it can help. */
export function SectionRecords<T>({
  query,
  failure,
  empty,
  skeletonRows = 3,
  children,
}: {
  query: { data: T[] | null; error: unknown; refetch: () => unknown };
  failure: string;
  empty: React.ReactNode;
  /** Placeholder rows, so the section keeps its height when the records arrive. */
  skeletonRows?: number;
  children: (rows: T[]) => React.ReactNode;
}) {
  const { t } = useLocale();
  const { data, error, refetch } = query;
  if (data === null) {
    if (!error)
      return (
        <div className="divide-y divide-border/60" aria-hidden="true">
          {Array.from({ length: skeletonRows }, (_, row) => `skeleton-${row}`).map((key) => (
            <div key={key} className="flex min-h-12 items-center py-2.5">
              <Skeleton className="h-4 w-1/2" />
            </div>
          ))}
        </div>
      );
    const transient = !(error instanceof ApiError) || error.status === 429 || error.status >= 500;
    return (
      <ContextualError
        message={apiErrorText(error, t, failure)}
        onRetry={transient ? () => void refetch() : undefined}
      />
    );
  }
  return <>{data.length === 0 ? empty : children(data)}</>;
}
