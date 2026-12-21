"use client";

import { domainScope, EVENTS, SSE_TOPICS } from "@hackos/shared/events";
import { isNotFoundError } from "@/lib/api";
import { apiErrorText } from "@/lib/api-error-text";
import { useLocale } from "@/lib/i18n";
import type { ServerStateKey } from "@/lib/server-state";
import { useLiveQuery } from "./use-live-query";

/**
 * A failed background read keeps the rows and sets `stale`; `errorMessage` appears
 * only with nothing to show or when the resource is gone.
 */
export function useLibraryList<T>(
  resourceKey: ServerStateKey,
  fetcher: (signal?: AbortSignal) => Promise<T>,
  failureKey: Parameters<ReturnType<typeof useLocale>["t"]>[0],
) {
  const { t } = useLocale();
  const { data, error, loading, stale, refetch } = useLiveQuery(
    fetcher,
    domainScope(SSE_TOPICS.LOGISTICS),
    [EVENTS.DOMAIN_CHANGED],
    { resourceKey },
  );
  const errorMessage =
    error && (data === null || isNotFoundError(error))
      ? apiErrorText(error, t, t(failureKey))
      : null;
  return { data, loading: loading && data === null, errorMessage, stale, refetch };
}
