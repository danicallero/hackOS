import { useCallback, useRef } from "react";

/**
 * A push takes a moment to start: taps on the same control in that moment would stack copies of
 * its destination (#935). Accepts one press, then none for a beat.
 */
const QUIET_MS = 1000;

export function usePressOnce() {
  const lastPress = useRef(0);
  return useCallback(() => {
    const now = Date.now();
    if (now - lastPress.current < QUIET_MS) return false;
    lastPress.current = now;
    return true;
  }, []);
}
