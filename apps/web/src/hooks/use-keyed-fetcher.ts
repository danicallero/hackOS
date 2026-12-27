"use client";

import { useEffect, useMemo } from "react";

/**
 * #2120: the latest fetcher of one key. A read that starts late for a key no longer on screen would
 * otherwise use the fetcher of the current one and store its data under the wrong key.
 */
export function useKeyedFetcher<F extends (signal: AbortSignal) => unknown>(
  keyValue: string,
  fetcher: F,
): { current: F } {
  const pinned = useMemo(() => ({ keyValue, current: null as F | null }), [keyValue]);
  pinned.current ??= fetcher;
  useEffect(() => {
    pinned.current = fetcher;
  }, [pinned, fetcher]);
  return pinned as { current: F };
}
