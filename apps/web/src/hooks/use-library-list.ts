"use client";

import { domainScope, EVENTS, SSE_TOPICS } from "@hackos/shared/events";
import { isNotFoundError } from "@/lib/api";
import type { ServerStateKey } from "@/lib/server-state";
import { useLiveQuery } from "./use-live-query";

/**
 * A failed background read keeps the rows and sets `staleError`; `error` appears
 * only with nothing to show or when the resource is gone.
 */
export function useLibraryList<T>(
  resourceKey: ServerStateKey,
  fetcher: (signal?: AbortSignal) => Promise<T>,
) {
  const { data, error, loading, stale, staleError, refetch } = useLiveQuery(
    fetcher,
    domainScope(SSE_TOPICS.LOGISTICS),
    [EVENTS.DOMAIN_CHANGED],
    { resourceKey },
  );
  return {
    data,
    loading: loading && data === null,
    error: data === null || isNotFoundError(error) ? error : null,
    stale,
    staleError,
    refetch,
  };
}
