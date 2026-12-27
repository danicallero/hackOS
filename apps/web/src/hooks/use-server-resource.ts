"use client";

import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import {
  expireServerState,
  invalidateServerState,
  peekServerState,
  readServerState,
  type ServerStateKey,
  serverStateEpoch,
  subscribeServerStateEpoch,
  subscribeServerStateInvalidations,
  subscribeServerStateLanguage,
  subscribeServerStateWrites,
  writeServerState,
} from "@/lib/server-state";
import { useKeyedFetcher } from "./use-keyed-fetcher";

const notReading = async () => ({ error: null });

type Result<T> = { stamp: string; data: T | null; error: unknown };

/**
 * #720, #1003: identity-scoped shared reads; failures surface as `error`. Use
 * `useLiveQuery` when SSE events should refresh the resource.
 */
export function useServerResource<T>(
  key: ServerStateKey,
  fetcher: (signal: AbortSignal) => Promise<T>,
  {
    enabled = true,
    namedByAccount = false,
  }: {
    enabled?: boolean;
    /** H50: the API writes its names in the account's language, so a change reads it again. */
    namedByAccount?: boolean;
  } = {},
): {
  data: T | null;
  error: unknown;
  loading: boolean;
  /** For a person's Retry or a local mutation: a failure returns to the loading state. */
  reload: () => Promise<{ error: unknown }>;
  /**
   * For realtime signals: whatever is on screen, a failure included, stays until the new result,
   * because steady events would otherwise keep the view on its skeleton (H55).
   */
  refresh: () => void;
  /** Stores a mutation's returned data for every reader of the key. */
  mutate: (data: T) => void;
} {
  const epoch = useSyncExternalStore(subscribeServerStateEpoch, serverStateEpoch, () => 0);
  const keyValue = JSON.stringify(key);
  const stamp = `${epoch}:${keyValue}`;
  const [result, setResult] = useState<Result<T> | null>(null);
  const readRef = useRef<() => Promise<{ error: unknown }>>(notReading);
  const keyedFetcher = useKeyedFetcher(keyValue, fetcher);
  const stableKey = useMemo(() => JSON.parse(keyValue) as ServerStateKey, [keyValue]);
  const shownKeyRef = useRef<ServerStateKey | null>(null);
  useEffect(() => {
    shownKeyRef.current = stableKey;
    return () => {
      shownKeyRef.current = null;
    };
  }, [stableKey]);

  useEffect(() => {
    if (!enabled) return;
    let cancelled = false;
    // A reload adds a read and never cancels the one in flight: with steady events none would
    // ever finish (H55).
    const read = () =>
      readServerState(stableKey, (signal) => keyedFetcher.current(signal)).then(
        (data) => {
          if (!cancelled) setResult({ stamp, data, error: null });
          return { error: null };
        },
        (error) => {
          if (cancelled) return { error };
          // Data already on screen survives a failed revalidation.
          setResult((prev) => {
            const kept =
              prev?.stamp === stamp ? prev.data : (peekServerState<T>(stableKey) ?? null);
            return { stamp, data: kept, error: kept === null ? error : null };
          });
          return { error };
        },
      );
    readRef.current = read;
    void read();
    return () => {
      cancelled = true;
      readRef.current = notReading;
    };
  }, [stamp, stableKey, keyedFetcher, enabled]);

  useEffect(() => {
    let subscribed = true;
    const unsubscribe = subscribeServerStateInvalidations((invalidated) => {
      // Whoever invalidates often reads in the same step; this read then joins that one.
      if (invalidated === keyValue)
        queueMicrotask(() => {
          if (subscribed) void readRef.current();
        });
    });
    return () => {
      subscribed = false;
      unsubscribe();
    };
  }, [keyValue]);

  useEffect(
    () =>
      subscribeServerStateWrites((written, data) => {
        if (written === keyValue) setResult({ stamp, data: data as T, error: null });
      }),
    [keyValue, stamp],
  );

  const revalidate = useCallback(() => {
    // An action can end after its view closed or moved to another key.
    if (shownKeyRef.current !== stableKey) {
      invalidateServerState(stableKey);
      return notReading();
    }
    expireServerState(stableKey);
    return readRef.current();
  }, [stableKey]);
  const refresh = useCallback(() => void revalidate(), [revalidate]);
  useEffect(
    () => (namedByAccount ? subscribeServerStateLanguage(refresh) : undefined),
    [namedByAccount, refresh],
  );

  const reload = useCallback(() => {
    const currentStamp = `${serverStateEpoch()}:${keyValue}`;
    setResult((current) =>
      current?.stamp === currentStamp && current.data !== null ? current : null,
    );
    return revalidate();
  }, [keyValue, revalidate]);

  const mutate = useCallback((data: T) => writeServerState(stableKey, data), [stableKey]);

  const current = result?.stamp === stamp ? result : null;
  const cached = current === null && enabled ? (peekServerState<T>(key) ?? null) : null;
  return {
    data: current?.data ?? cached,
    error: current?.error ?? null,
    loading: enabled && current === null && cached === null,
    reload,
    refresh,
    mutate,
  };
}
