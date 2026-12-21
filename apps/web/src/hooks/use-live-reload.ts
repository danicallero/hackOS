"use client";

import { useEffect, useRef } from "react";
import { useEventSource } from "./use-event-source";

const LIVE_RELOAD_DEBOUNCE_MS = 200;

/**
 * For views that own their loader and must not clobber form or optimistic state.
 * Prefer `useLiveQuery` for a plain read model.
 */
export function useLiveReload(
  scope: string,
  events: readonly string[],
  reload: () => void,
  { enabled = true }: { enabled?: boolean } = {},
): void {
  const reloadRef = useRef(reload);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => {
    reloadRef.current = reload;
  }, [reload]);
  useEffect(
    () => () => {
      if (timer.current) clearTimeout(timer.current);
      timer.current = null;
    },
    [],
  );

  useEventSource(scope, {
    events,
    enabled,
    onEvent: () => {
      if (timer.current) return;
      timer.current = setTimeout(() => {
        timer.current = null;
        reloadRef.current();
      }, LIVE_RELOAD_DEBOUNCE_MS);
    },
  });
}
