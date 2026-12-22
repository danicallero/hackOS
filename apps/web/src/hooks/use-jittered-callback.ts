"use client";

import { useCallback, useEffect, useRef } from "react";

/**
 * Calls made while one is pending coalesce. The spread lets the server's shared
 * cache answer a crowd's refetches from memory.
 */
export function useJitteredCallback(callback: () => void, maxDelayMs: number): () => void {
  const latest = useRef(callback);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => {
    latest.current = callback;
  }, [callback]);
  useEffect(
    () => () => {
      if (timer.current) clearTimeout(timer.current);
      timer.current = null;
    },
    [],
  );
  return useCallback(() => {
    if (timer.current) return;
    timer.current = setTimeout(() => {
      timer.current = null;
      latest.current();
    }, Math.random() * maxDelayMs);
  }, [maxDelayMs]);
}
