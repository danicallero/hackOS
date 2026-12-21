"use client";

import { useEffect, useRef, useState } from "react";

interface DebouncedSearchOptions {
  enabled?: boolean;
  delayMs?: number;
  minLength?: number;
  /** Change it to repeat an unchanged query (a retry button). */
  retryKey?: number;
}

/**
 * Superseded searches are aborted; the previous result stays while the next loads,
 * and a failure is `error`, never an empty list.
 */
export function useDebouncedSearch<T>(
  query: string,
  fetcher: (query: string, signal: AbortSignal) => Promise<T>,
  { enabled = true, delayMs = 250, minLength = 0, retryKey = 0 }: DebouncedSearchOptions = {},
): { result: T | null; loading: boolean; error: boolean } {
  const [state, setState] = useState<{ result: T | null; loading: boolean; error: boolean }>({
    result: null,
    loading: false,
    error: false,
  });
  const fetcherRef = useRef(fetcher);
  useEffect(() => {
    fetcherRef.current = fetcher;
  });
  const trimmed = query.trim();
  const searchable = enabled && trimmed.length >= minLength;

  // biome-ignore lint/correctness/useExhaustiveDependencies: retryKey intentionally repeats an unchanged query.
  useEffect(() => {
    if (!searchable) return;
    const controller = new AbortController();
    const timer = setTimeout(async () => {
      setState((current) => ({ ...current, loading: true, error: false }));
      try {
        const result = await fetcherRef.current(trimmed, controller.signal);
        if (!controller.signal.aborted) setState({ result, loading: false, error: false });
      } catch {
        if (!controller.signal.aborted) setState({ result: null, loading: false, error: true });
      }
    }, delayMs);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [searchable, trimmed, delayMs, retryKey]);

  return state;
}
