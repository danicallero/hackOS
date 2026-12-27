import { useCallback, useRef } from "react";

/**
 * A Retry outlives the render it was offered from: through this it runs with what the form holds
 * when it is pressed, not with what failed (#2120).
 */
export function useLatestCallback<A extends unknown[], R>(
  callback: (...args: A) => R,
): (...args: A) => R {
  const latest = useRef(callback);
  latest.current = callback;
  return useCallback((...args: A) => latest.current(...args), []);
}
