import { useCallback, useEffect, useRef, useState } from "react";
import { AppState, type AppStateStatus } from "react-native";

import { readCachedValue, writeCachedValue } from "./offline-cache";
import { toError } from "./to-error";
import { useRetryOnReconnect } from "./use-retry-on-reconnect";

/** When each cache key last completed a network read in this session, shared by every screen using it. */
const lastNetworkRead = new Map<string, number>();

type Updater<T> = T | ((current: T | null) => T | null);
type CacheFetcher<T> = (signal?: AbortSignal) => Promise<T>;

/** A suspended app must revalidate before trusting a cached read model again. */
export const BACKGROUND_REVALIDATION_MS = 60_000;

export interface UseCachedApiOptions {
  /** Do not read, fetch, or expose account-owned data before identity is known. */
  enabled?: boolean;
  pollMs?: number;
  /** SSE-backed models poll only while their logical scope is disconnected (#892). */
  pollWhen?: () => boolean;
  /** Set to 0 to opt out of the long-background revalidation. */
  backgroundRevalidationMs?: number;
  /**
   * Render the persisted payload while the first request is in flight, for
   * reads that must not wait on a slow or unreachable server (Wallet QR, H28).
   */
  cacheFirst?: boolean;
}

/**
 * Keeps the last successful API payload on device. By default cached data is
 * only exposed after a request fails, so online users never see a stale-data
 * flash; `cacheFirst` callers show it immediately instead. Reads
 * revalidate quietly after a long app suspension; callers with an SSE-backed
 * view can also opt into a foreground safety poll.
 */
export function useCachedApi<T>(
  cacheKey: string,
  fetcher: CacheFetcher<T>,
  {
    enabled = true,
    pollMs = 0,
    pollWhen,
    backgroundRevalidationMs = BACKGROUND_REVALIDATION_MS,
    cacheFirst = false,
  }: UseCachedApiOptions = {},
) {
  const [data, setDataState] = useState<T | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<Error | null>(null);
  const [staleSince, setStaleSince] = useState<string | null>(null);
  const dataRef = useRef<T | null>(null);
  const updatedAtRef = useRef<string | null>(null);
  const requestId = useRef(0);
  const inFlight = useRef<Promise<void> | null>(null);
  const inFlightCacheKey = useRef<string | null>(null);
  const inFlightController = useRef<AbortController | null>(null);
  const dataCacheKey = useRef<string | null>(null);
  const shownCacheKey = useRef(cacheKey);
  shownCacheKey.current = cacheKey;
  const appStateRef = useRef<AppStateStatus>(AppState.currentState);
  const awaySinceRef = useRef<number | null>(
    AppState.currentState === "active" ? null : Date.now(),
  );

  /**
   * An action can end after the view moved to another key. It must not touch what is on screen
   * (#2120), so its own key is only marked to be read again.
   */
  const leftKey = useCallback(() => {
    if (shownCacheKey.current === cacheKey) return false;
    lastNetworkRead.delete(cacheKey);
    return true;
  }, [cacheKey]);

  const setData = useCallback(
    (updater: Updater<T>, persist = true) => {
      if (!enabled || leftKey()) return;
      const current = dataCacheKey.current === cacheKey ? dataRef.current : null;
      const next =
        typeof updater === "function"
          ? (updater as (current: T | null) => T | null)(current)
          : updater;
      dataRef.current = next;
      dataCacheKey.current = cacheKey;
      setDataState(next);
      if (persist && next !== null) {
        const updatedAt = new Date().toISOString();
        updatedAtRef.current = updatedAt;
        void writeCachedValue(cacheKey, next, updatedAt);
      }
    },
    [cacheKey, enabled, leftKey],
  );

  const load = useCallback((): Promise<void> => {
    if (!enabled || leftKey()) return Promise.resolve();
    if (inFlight.current && inFlightCacheKey.current === cacheKey) return inFlight.current;

    if (inFlight.current && inFlightCacheKey.current !== cacheKey) {
      inFlightController.current?.abort();
    }
    const currentRequest = ++requestId.current;
    const controller = new AbortController();
    inFlightController.current = controller;
    // Background recovery and safety polling must not replace a rendered
    // read model with a loading state while the request is in flight.
    if (dataCacheKey.current !== cacheKey || dataRef.current === null) setLoading(true);
    const request = (async () => {
      setError(null);
      let settled = false;
      if (cacheFirst && (dataCacheKey.current !== cacheKey || dataRef.current === null)) {
        // Read storage alongside the request, not before it. The network
        // result always wins: a late cache read never replaces it.
        void readCachedValue<T>(cacheKey).then((cached) => {
          if (!cached || settled || currentRequest !== requestId.current) return;
          if (dataCacheKey.current === cacheKey && dataRef.current !== null) return;
          dataRef.current = cached.data;
          dataCacheKey.current = cacheKey;
          updatedAtRef.current = cached.updatedAt;
          setDataState(cached.data);
          setLoading(false);
        });
      }
      try {
        const next = await fetcher(controller.signal).finally(() => {
          settled = true;
        });
        if (currentRequest !== requestId.current) return;
        const updatedAt = new Date().toISOString();
        dataRef.current = next;
        dataCacheKey.current = cacheKey;
        updatedAtRef.current = updatedAt;
        setDataState(next);
        setStaleSince(null);
        await writeCachedValue(cacheKey, next, updatedAt);
        lastNetworkRead.set(cacheKey, Date.now());
      } catch (cause) {
        if (currentRequest !== requestId.current) return;
        const cached = await readCachedValue<T>(cacheKey);
        if (currentRequest !== requestId.current) return;
        if (cached) {
          dataRef.current = cached.data;
          dataCacheKey.current = cacheKey;
          updatedAtRef.current = cached.updatedAt;
          setDataState(cached.data);
          setStaleSince(cached.updatedAt);
        } else if (dataCacheKey.current !== cacheKey || dataRef.current === null) {
          setError(toError(cause));
        } else {
          // Rendered data whose persisted copy is gone (a failed cache write) is
          // still stale after a failed revalidation: say so instead of failing silently.
          setStaleSince(updatedAtRef.current ?? new Date().toISOString());
        }
      } finally {
        if (currentRequest === requestId.current) setLoading(false);
      }
    })().finally(() => {
      if (inFlight.current !== request) return;
      inFlight.current = null;
      inFlightCacheKey.current = null;
      inFlightController.current = null;
    });
    inFlight.current = request;
    inFlightCacheKey.current = cacheKey;
    return request;
  }, [cacheFirst, cacheKey, enabled, fetcher, leftKey]);

  /**
   * Reads from the network unless this key was read less than `maxAgeMs` ago by any screen: then
   * the stored copy is shown without a request. Events and pull-to-refresh still call `load`.
   */
  const loadIfStale = useCallback(
    async (maxAgeMs: number): Promise<void> => {
      const fresh = Date.now() - (lastNetworkRead.get(cacheKey) ?? 0) < maxAgeMs;
      if (!enabled || !fresh) return load();
      if (dataCacheKey.current === cacheKey && dataRef.current !== null) return;
      const cached = await readCachedValue<T>(cacheKey);
      if (leftKey()) return;
      if (!cached) return load();
      if (dataCacheKey.current === cacheKey && dataRef.current !== null) return;
      dataRef.current = cached.data;
      dataCacheKey.current = cacheKey;
      updatedAtRef.current = cached.updatedAt;
      setDataState(cached.data);
      setLoading(false);
    },
    [cacheKey, enabled, leftKey, load],
  );

  useEffect(() => {
    if (enabled) return;
    requestId.current += 1;
    inFlightController.current?.abort();
    inFlightController.current = null;
    inFlight.current = null;
    inFlightCacheKey.current = null;
    dataRef.current = null;
    dataCacheKey.current = null;
    // Account gate must clear sensitive data immediately.
    setDataState(null);
    setStaleSince(null);
    setError(null);
    setLoading(false);
  }, [enabled]);

  // AppState can move directly from background to active, or pass through
  // iOS's short inactive state. Only a meaningful interruption triggers a
  // quiet foreground read, so Control Center does not cause a refresh flash.
  useEffect(() => {
    if (!enabled || backgroundRevalidationMs <= 0) return;
    const subscription = AppState.addEventListener("change", (nextState) => {
      if (nextState !== "active") {
        awaySinceRef.current ??= Date.now();
      } else if (appStateRef.current !== "active") {
        const wasAwayLongEnough =
          awaySinceRef.current !== null &&
          Date.now() - awaySinceRef.current >= backgroundRevalidationMs;
        awaySinceRef.current = null;
        if (wasAwayLongEnough) void load();
      }
      appStateRef.current = nextState;
    });
    return () => subscription.remove();
  }, [backgroundRevalidationMs, enabled, load]);

  // A stream reconnect is event-driven, but a failed stream can otherwise
  // leave its last successful cache in place indefinitely. Poll only while
  // the app is active; the foreground handler above covers suspension.
  useEffect(() => {
    if (!enabled || pollMs <= 0) return;
    const interval = setInterval(() => {
      if (AppState.currentState === "active" && (pollWhen?.() ?? true)) void load();
    }, pollMs);
    return () => clearInterval(interval);
  }, [enabled, load, pollMs, pollWhen]);

  useRetryOnReconnect(enabled && error !== null, load);

  return {
    data: enabled && dataCacheKey.current === cacheKey ? data : null,
    error: enabled ? error : null,
    loading: enabled ? loading : false,
    staleSince: enabled && dataCacheKey.current === cacheKey ? staleSince : null,
    load,
    loadIfStale,
    setData,
  };
}
