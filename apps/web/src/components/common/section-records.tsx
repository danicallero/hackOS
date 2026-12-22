"use client";

import { LoadFailure } from "@/components/common/load-failure";
import { SkeletonRows } from "@/components/common/skeletons";

export function SectionRecords<T>({
  query,
  failure,
  empty,
  children,
}: {
  query: { data: T[] | null; error: unknown; refetch: () => unknown };
  failure: string;
  empty: React.ReactNode;
  children: (rows: T[]) => React.ReactNode;
}) {
  const { data, error, refetch } = query;
  if (data === null) {
    if (!error) return <SkeletonRows />;
    return <LoadFailure title={failure} error={error} onRetry={() => void refetch()} />;
  }
  return <>{data.length === 0 ? empty : children(data)}</>;
}
