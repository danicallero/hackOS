"use client";

import { useSearchParams } from "next/navigation";
import { useCallback, useState } from "react";

/** Marks the history entry a phone added on opening an item, so closing it can go back. */
const OPENED = "__hackosSplitItem";
const NARROW = 768;

/**
 * The open item of a `SplitView`, kept in `?item=` (H55). On a phone opening an item adds a history
 * entry, so the phone's own back returns to the list; elsewhere the address is replaced.
 */
export function useSplitItem(param = "item") {
  const requested = useSearchParams()?.get(param) ?? null;
  const [key, setKeyState] = useState(requested);
  // Adjusted during render, as `useUrlTab` does, so Back shows its item without an extra tick.
  const [tracked, setTracked] = useState(requested);
  if (requested !== tracked) {
    setTracked(requested);
    setKeyState(requested);
  }

  const setKey = useCallback(
    (next: string | null) => {
      setKeyState(next);
      const url = new URL(window.location.href);
      const current = url.searchParams.get(param);
      // R003: never write a URL that is already canonical.
      if (current === next) return;
      const opened = Boolean(window.history.state?.[OPENED]);
      if (next === null) {
        if (opened) return window.history.back();
        url.searchParams.delete(param);
        window.history.replaceState(null, "", url);
        return;
      }
      url.searchParams.set(param, next);
      if (current === null && window.innerWidth < NARROW)
        window.history.pushState({ [OPENED]: true }, "", url);
      else window.history.replaceState(opened ? { [OPENED]: true } : null, "", url);
    },
    [param],
  );
  return [key, setKey] as const;
}
