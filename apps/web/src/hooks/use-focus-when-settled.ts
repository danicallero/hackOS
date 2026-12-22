import { useCallback, useEffect, useReducer, useRef } from "react";

/**
 * Moves focus once React has applied the end of a save. A frame callback can run before that,
 * while the target is still disabled or not mounted, and focusing it then does nothing.
 */
export function useFocusWhenSettled(busy: boolean): (focus: () => void) => void {
  const pending = useRef<(() => void) | null>(null);
  const [, rerender] = useReducer((count: number) => count + 1, 0);
  const run = useCallback(() => {
    const focus = pending.current;
    pending.current = null;
    focus?.();
  }, []);
  useEffect(() => {
    if (!busy) run();
  });
  useEffect(() => run, [run]);
  return useCallback((focus) => {
    pending.current = focus;
    rerender();
  }, []);
}
