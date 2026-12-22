"use client";

import { useCallback, useEffect, useRef } from "react";
import { useEventSource } from "@/lib/use-event-source";

const LIVE_RELOAD_DEBOUNCE_MS = 200;

/**
 * For views that own their loader and must not clobber form or optimistic state.
 * Prefer `useLiveQuery` for a plain read model. Return the loader's promise: events that arrive
 * while it runs cause one more load after it, so steady events cannot starve it.
 */
export function useLiveReload(
  scope: string,
  events: readonly string[],
  reload: () => unknown,
  { enabled = true }: { enabled?: boolean } = {},
): void {
  const reloadRef = useRef(reload);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const running = useRef(false);
  const queued = useRef(false);
  const mounted = useRef(true);
  useEffect(() => {
    reloadRef.current = reload;
  }, [reload]);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      if (timer.current) clearTimeout(timer.current);
      timer.current = null;
    };
  }, []);

  const schedule = useCallback(() => {
    if (running.current) {
      queued.current = true;
      return;
    }
    if (timer.current || !mounted.current) return;
    timer.current = setTimeout(() => {
      timer.current = null;
      const result = reloadRef.current();
      if (!(result instanceof Promise)) return;
      running.current = true;
      void result.finally(() => {
        running.current = false;
        if (!queued.current) return;
        queued.current = false;
        schedule();
      });
    }, LIVE_RELOAD_DEBOUNCE_MS);
  }, []);

  useEventSource(scope, {
    events,
    enabled,
    onEvent: schedule,
  });
}
