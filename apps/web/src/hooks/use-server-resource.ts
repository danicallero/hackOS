"use client";

import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react";
import {
  expireServerState,
  peekServerState,
  readServerState,
  type ServerStateKey,
  serverStateEpoch,
  subscribeServerStateEpoch,
  subscribeServerStateLanguage,
  subscribeServerStateWrites,
  writeServerState,
} from "@/lib/server-state";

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
  const fetcherRef = useRef(fetcher);
  const keyRef = useRef(key);
  useEffect(() => {
    fetcherRef.current = fetcher;
    keyRef.current = key;
  }, [fetcher, key]);

  useEffect(() => {
    if (!enabled) return;
    let cancelled = false;
    // A reload adds a read and never cancels the one in flight: with steady events none would
    // ever finish (H55).
    const read = () =>
      readServerState(keyRef.current, (signal) => fetcherRef.current(signal)).then(
        (data) => {
          if (!cancelled) setResult({ stamp, data, error: null });
          return { error: null };
        },
        (error) => {
          if (cancelled) return { error };
          // Data already on screen survives a failed revalidation.
          setResult((prev) => {
            const kept =
              prev?.stamp === stamp ? prev.data : (peekServerState<T>(keyRef.current) ?? null);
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
  }, [stamp, enabled]);

  useEffect(
    () =>
      subscribeServerStateWrites((written, data) => {
        if (written === keyValue) setResult({ stamp, data: data as T, error: null });
      }),
    [keyValue, stamp],
  );

  const revalidate = useCallback(() => {
    expireServerState(keyRef.current);
    return readRef.current();
  }, []);
  const refresh = useCallback(() => void revalidate(), [revalidate]);
  useEffect(
    () => (namedByAccount ? subscribeServerStateLanguage(refresh) : undefined),
    [namedByAccount, refresh],
  );

  const reload = useCallback(() => {
    const currentStamp = `${serverStateEpoch()}:${JSON.stringify(keyRef.current)}`;
    setResult((current) =>
      current?.stamp === currentStamp && current.data !== null ? current : null,
    );
    return revalidate();
  }, [revalidate]);

  const mutate = useCallback((data: T) => {
    writeServerState(keyRef.current, data);
    setResult({
      stamp: `${serverStateEpoch()}:${JSON.stringify(keyRef.current)}`,
      data,
      error: null,
    });
  }, []);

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
