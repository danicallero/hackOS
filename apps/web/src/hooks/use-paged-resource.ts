"use client";

import { useState } from "react";
import { useServerResource } from "@/hooks/use-server-resource";
import type { ServerStateKey } from "@/lib/server-state";

/**
 * `useServerResource` for one page of a filtered list: while the next page or
 * filter loads, the previous page stays on screen instead of collapsing the
 * table and its counts.
 */
export function usePagedResource<T>(
  key: ServerStateKey,
  fetcher: (signal: AbortSignal) => Promise<T>,
) {
  const resource = useServerResource(key, fetcher);
  const [last, setLast] = useState<T | null>(null);
  if (resource.data !== null && resource.data !== last) setLast(resource.data);
  return {
    ...resource,
    data: resource.data ?? last,
    /** True until the first page ever settles. */
    initialLoading: resource.loading && last === null,
  };
}
