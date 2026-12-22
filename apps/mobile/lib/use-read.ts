import { useCallback, useEffect, useRef, useState } from "react";

/**
 * A secondary read whose failure must stay visible: render `error` with `RequestFeedback` and
 * `retry`. `read` must be memoized; null turns it off.
 */
export function useRead<T>(read: (() => Promise<T>) | null, onValue: (value: T) => void) {
  const [error, setError] = useState<Error | null>(null);
  const generation = useRef(0);
  const receive = useRef(onValue);
  receive.current = onValue;

  const retry = useCallback(async () => {
    const mine = ++generation.current;
    setError(null);
    if (!read) return;
    try {
      const value = await read();
      if (mine === generation.current) receive.current(value);
    } catch (cause) {
      if (mine !== generation.current) return;
      setError(cause instanceof Error ? cause : new Error(String(cause)));
    }
  }, [read]);

  useEffect(() => {
    void retry();
    return () => {
      generation.current += 1;
    };
  }, [retry]);

  return { error, retry };
}
