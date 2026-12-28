import { useFocusEffect } from "expo-router";
import { useCallback, useState } from "react";

/**
 * The time, read again every `ms` while the page is in view. A page stays mounted under those opened
 * over it, so a clock of its own would repaint it for nobody. (H55)
 */
export function useClock(ms: number): number {
  const [now, setNow] = useState(() => Date.now());
  useFocusEffect(
    useCallback(() => {
      setNow((last) => (Date.now() - last < ms ? last : Date.now()));
      const timer = setInterval(() => setNow(Date.now()), ms);
      return () => clearInterval(timer);
    }, [ms]),
  );
  return now;
}
