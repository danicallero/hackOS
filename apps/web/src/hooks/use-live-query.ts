"use client";

import type { SseEnvelope } from "@hackos/shared/events";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { isNotFoundError } from "@/lib/api";
import {
  observeRefetch,
  type RealtimeRefetchTrigger,
  telemetryScopeForRealtimeScope,
} from "@/lib/realtime-telemetry";
import {
  expireServerState,
  invalidateServerState,
  peekServerState,
  readServerState,
  type ServerStateKey,
  subscribeServerStateInvalidations,
  subscribeServerStateWrites,
} from "@/lib/server-state";
import type { SseResyncContext } from "@/lib/sse-broker";
import { useEventSource } from "@/lib/use-event-source";
import { useKeyedFetcher } from "./use-keyed-fetcher";

const FALLBACK_POLL_MS = 15_000;
const BACKGROUND_REVALIDATION_MS = 60_000;
/** Steady events keep restarting the debounce; a refetch still runs at least this often. */
const MAX_REFETCH_WAIT_MS = 1_000;
/** #1012. */
const STALE_BASE_DELAY_MS = 5_000;
const STALE_MAX_DELAY_MS = 60_000;
const stableResourceKeys = new Map<string, ServerStateKey | undefined>();

function stableResourceKey(value: string): ServerStateKey | undefined {
  const cached = stableResourceKeys.get(value);
  if (cached !== undefined || stableResourceKeys.has(value)) return cached;
  const parsed = value === "null" ? undefined : (JSON.parse(value) as ServerStateKey);
  stableResourceKeys.set(value, parsed);
  return parsed;
}

/**
 * #1012 failure policy: a failed first read sets `error`; a failed refetch keeps the
 * data, sets `stale` and retries with backoff. A 404 always sets `error`, and so
 * does a failed manual `refetch()` (H38, H41-H42), so quiet pages show `error` only
 * when `data` is null or `isNotFoundError(error)`.
 */
export function useLiveQuery<T>(
  fetcher: (signal?: AbortSignal) => Promise<T>,
  scope: string,
  eventNames: readonly string[],
  {
    enabled = true,
    debounceMs = 150,
    jitterMs,
    queryKey = [],
    resourceKey: requestedResourceKey,
    identityKey = null,
    onEvent: onMatchingEvent,
    onResync,
  }: {
    enabled?: boolean;
    debounceMs?: number;
    /** Random delay up to this, instead of `debounceMs`, to spread public refetches. */
    jitterMs?: number;
    queryKey?: readonly unknown[];
    /** Include every parameter the fetcher uses. */
    resourceKey: ServerStateKey;
    identityKey?: string | number | null;
    onEvent?: (event: SseEnvelope) => void;
    onResync?: (context: SseResyncContext) => void;
  },
): {
  data: T | null;
  error: unknown;
  loading: boolean;
  stale: boolean;
  /** Why the last background refresh failed, while `stale`. */
  staleError: unknown;
  connected: boolean;
  hasConnected: boolean;
  /** Settles when the read does, whatever its outcome, so a Retry can show it is running. */
  refetch: (trigger?: RealtimeRefetchTrigger) => Promise<void>;
} {
  const resourceKeyValue = JSON.stringify(requestedResourceKey);
  // The key is compared by value, so equal inline arrays do not restart a read.
  const resourceKey = stableResourceKey(resourceKeyValue) as ServerStateKey;
  const [data, setData] = useState<T | null>(() =>
    enabled ? (peekServerState<T>(resourceKey) ?? null) : null,
  );
  const [error, setError] = useState<unknown>(null);
  const [loading, setLoading] = useState(data === null);
  const [staleError, setStaleError] = useState<unknown>(null);
  const staleAttemptsRef = useRef(0);
  const staleTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const keyedFetcher = useKeyedFetcher(resourceKeyValue, fetcher);

  const telemetryScope = useMemo(() => telemetryScopeForRealtimeScope(scope), [scope]);
  const requestRef = useRef<{
    cancelled: boolean;
    queuedTrigger: RealtimeRefetchTrigger | null;
    trigger: RealtimeRefetchTrigger;
  } | null>(null);
  const disposedRef = useRef(false);
  const shownKeyRef = useRef(resourceKey);
  const refetchRef = useRef<(trigger?: RealtimeRefetchTrigger) => void>(() => undefined);
  const dataRef = useRef<T | null>(data);
  const waitingRef = useRef<Array<() => void>>([]);
  const settleWaiting = useCallback(() => {
    for (const settle of waitingRef.current.splice(0)) settle();
  }, []);

  // An action can end after its view closed or moved to another key.
  const isShown = useCallback(
    () => !disposedRef.current && shownKeyRef.current === resourceKey,
    [resourceKey],
  );

  const refetch = useCallback(
    (trigger: RealtimeRefetchTrigger = "manual") => {
      if (!isShown()) return;
      const current = requestRef.current;
      // No event invalidates the shared value after a disconnect or resume.
      if (trigger === "poll" || trigger === "visibility" || trigger === "retry") {
        invalidateServerState(resourceKey);
        if (current) current.cancelled = true;
      }
      if (current) {
        // One trailing read, so an event burst does not fan out into N reads.
        current.queuedTrigger = trigger;
        return;
      }

      const request = {
        cancelled: false,
        queuedTrigger: null as RealtimeRefetchTrigger | null,
        trigger,
      };
      requestRef.current = request;
      observeRefetch(telemetryScope, trigger);

      readServerState(resourceKey, (signal) => keyedFetcher.current(signal))
        .then((d) => {
          if (!request.cancelled) {
            dataRef.current = d;
            setData(d);
            setError(null);
            staleAttemptsRef.current = 0;
            if (staleTimerRef.current) clearTimeout(staleTimerRef.current);
            staleTimerRef.current = null;
            setStaleError(null);
          }
        })
        .catch((e) => {
          if (request.cancelled) return;
          // A transient error must not replace a painted screen while SSE recovers; manual
          // retries still surface it (H38, H41-H42).
          const keepsData = dataRef.current !== null && !isNotFoundError(e);
          if (!keepsData || request.trigger === "manual" || request.trigger === "retry") {
            setError(e);
          }
          if (keepsData) {
            setStaleError(e);
            if (staleTimerRef.current) clearTimeout(staleTimerRef.current);
            const delay = Math.min(
              STALE_BASE_DELAY_MS * 2 ** staleAttemptsRef.current,
              STALE_MAX_DELAY_MS,
            );
            staleAttemptsRef.current += 1;
            // "poll" keeps the retry's own failure from replacing the painted data.
            staleTimerRef.current = setTimeout(() => {
              staleTimerRef.current = null;
              refetchRef.current("poll");
            }, delay);
          }
        })
        .finally(() => {
          if (!request.cancelled) setLoading(false);
          if (requestRef.current !== request) return;
          requestRef.current = null;
          if (!disposedRef.current && request.queuedTrigger) {
            refetchRef.current(request.queuedTrigger);
          } else {
            settleWaiting();
          }
        });
    },
    [telemetryScope, resourceKey, keyedFetcher, isShown, settleWaiting],
  );

  useEffect(() => {
    refetchRef.current = refetch;
  }, [refetch]);

  useEffect(
    () =>
      subscribeServerStateWrites((written, next) => {
        if (!enabled || written !== resourceKeyValue) return;
        dataRef.current = next as T;
        setData(next as T);
        setError(null);
      }),
    [enabled, resourceKeyValue],
  );

  useEffect(() => {
    if (!enabled) return;
    let subscribed = true;
    const unsubscribe = subscribeServerStateInvalidations((invalidated) => {
      if (invalidated !== resourceKeyValue) return;
      const before = requestRef.current;
      // Whoever invalidates often refetches in the same step; that read is enough.
      queueMicrotask(() => {
        const current = requestRef.current;
        if (!subscribed || (current && (current !== before || current.queuedTrigger))) return;
        refetchRef.current("sse");
      });
    });
    return () => {
      subscribed = false;
      unsubscribe();
    };
  }, [enabled, resourceKeyValue]);

  const queryKeyValue = JSON.stringify(queryKey);

  // biome-ignore lint/correctness/useExhaustiveDependencies: queryKeyValue intentionally refetches when caller scope changes.
  useEffect(() => {
    disposedRef.current = false;
    shownKeyRef.current = resourceKey;
    staleAttemptsRef.current = 0;
    if (staleTimerRef.current) clearTimeout(staleTimerRef.current);
    staleTimerRef.current = null;
    // A new key must not inherit the previous key's stale flag.
    setStaleError(null);
    if (!enabled) return;
    const settled = peekServerState<T>(resourceKey);
    if (settled !== undefined) {
      dataRef.current = settled;
      setData(settled);
      setLoading(false);
    } else {
      setLoading(true);
    }
    refetch();
    return () => {
      // A cancelled request left here would queue a second read and hide the first failure.
      if (requestRef.current) requestRef.current.cancelled = true;
      requestRef.current = null;
      settleWaiting();
    };
  }, [enabled, refetch, queryKeyValue, resourceKey, settleWaiting]);

  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const waitingSinceRef = useRef<number | null>(null);
  const onMatchingEventRef = useRef(onMatchingEvent);
  const onResyncRef = useRef(onResync);
  useEffect(() => {
    onMatchingEventRef.current = onMatchingEvent;
    onResyncRef.current = onResync;
  }, [onMatchingEvent, onResync]);

  const scheduleRefetch = useCallback(() => {
    expireServerState(resourceKey);
    if (timer.current) clearTimeout(timer.current);
    const now = Date.now();
    waitingSinceRef.current ??= now;
    const delay = jitterMs === undefined ? debounceMs : Math.random() * jitterMs;
    const maxWait = Math.max(MAX_REFETCH_WAIT_MS, debounceMs, jitterMs ?? 0);
    timer.current = setTimeout(
      () => {
        timer.current = null;
        waitingSinceRef.current = null;
        refetch("sse");
      },
      Math.max(0, Math.min(delay, waitingSinceRef.current + maxWait - now)),
    );
  }, [refetch, debounceMs, jitterMs, resourceKey]);

  const onEvent = useCallback(
    (event: SseEnvelope) => {
      onMatchingEventRef.current?.(event);
      scheduleRefetch();
    },
    [scheduleRefetch],
  );

  const { connected, hasConnected } = useEventSource(scope, {
    events: eventNames,
    onEvent,
    enabled,
    identityKey,
    onResync: (context) => {
      onResyncRef.current?.(context);
      scheduleRefetch();
    },
  });

  // A backgrounded browser can drop SSE events while still reporting the stream open
  // (H38, H41-H42).
  const hiddenAtRef = useRef<number | null>(null);
  useEffect(() => {
    if (!enabled || typeof document === "undefined") return;
    if (document.visibilityState === "hidden" && hiddenAtRef.current === null) {
      hiddenAtRef.current = Date.now();
    }

    const onVisibilityChange = () => {
      if (document.visibilityState === "hidden") {
        hiddenAtRef.current ??= Date.now();
        return;
      }
      if (document.visibilityState !== "visible") return;

      const hiddenAt = hiddenAtRef.current;
      hiddenAtRef.current = null;
      if (
        hiddenAt !== null &&
        (Date.now() - hiddenAt >= BACKGROUND_REVALIDATION_MS || !connected)
      ) {
        refetch("visibility");
      }
    };

    document.addEventListener("visibilitychange", onVisibilityChange);
    return () => document.removeEventListener("visibilitychange", onVisibilityChange);
  }, [connected, enabled, refetch]);

  // Poll only while the tab is visible, so throttled background timers cannot burst
  // (H38, H41-H42).
  useEffect(() => {
    if (!enabled || connected || typeof document === "undefined") return;
    const poll = window.setInterval(() => {
      if (document.visibilityState === "visible") refetch("poll");
    }, FALLBACK_POLL_MS);
    return () => window.clearInterval(poll);
  }, [connected, enabled, refetch]);

  useEffect(
    () => () => {
      disposedRef.current = true;
      if (timer.current) clearTimeout(timer.current);
      if (staleTimerRef.current) clearTimeout(staleTimerRef.current);
      if (requestRef.current) requestRef.current.cancelled = true;
    },
    [],
  );

  // A caller's refetch follows a local change that no SSE event invalidated.
  const refetchFresh = useCallback(
    (trigger: RealtimeRefetchTrigger = "manual") => {
      if (!isShown()) {
        invalidateServerState(resourceKey);
        return Promise.resolve();
      }
      if (trigger === "manual") {
        invalidateServerState(resourceKey);
        if (requestRef.current) requestRef.current.cancelled = true;
      }
      return new Promise<void>((resolve) => {
        waitingRef.current.push(resolve);
        refetch(trigger);
      });
    },
    [isShown, refetch, resourceKey],
  );

  return {
    data,
    error,
    loading,
    stale: staleError !== null,
    staleError,
    connected,
    hasConnected,
    refetch: refetchFresh,
  };
}
