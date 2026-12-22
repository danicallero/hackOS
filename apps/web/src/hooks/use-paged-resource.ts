"use client";

import { useState } from "react";
import { useServerResource } from "@/hooks/use-server-resource";
import type { ServerStateKey } from "@/lib/server-state";

/**
 * Keeps the previous page on screen while the next loads, so the table and counts
 * do not collapse.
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
    initialLoading: resource.loading && last === null,
  };
}
