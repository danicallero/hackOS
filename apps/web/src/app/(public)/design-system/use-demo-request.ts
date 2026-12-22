import { useEffect, useRef, useState } from "react";

/** Stands in for a request, so an example shows its wait and then its result. */
export function useDemoRequest() {
  const [pending, setPending] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(
    () => () => {
      if (timer.current) clearTimeout(timer.current);
    },
    [],
  );
  const run = (onDone?: () => void) => {
    setPending(true);
    timer.current = setTimeout(() => {
      setPending(false);
      onDone?.();
    }, 1500);
  };
  return [pending, run] as const;
}
