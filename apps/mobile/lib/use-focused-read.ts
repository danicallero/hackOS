import { useFocusEffect } from "expo-router";
import { useCallback, useRef, useState } from "react";
import { useRead } from "@/lib/use-read";

/**
 * Reads again each time the page comes back to the front; what was shown stays until then. `read`
 * must be memoized: another one is another page, and starts empty.
 */
export function useFocusedRead<T>(read: (() => Promise<T>) | null) {
  const [shown, setShown] = useState<{ read: typeof read; value: T } | null>(null);
  const { error, retry } = useRead(read, (value) => setShown({ read, value }));
  const started = useRef<typeof retry | null>(null);
  useFocusEffect(
    useCallback(() => {
      if (started.current === retry) void retry();
      started.current = retry;
    }, [retry]),
  );
  return { data: shown && shown.read === read ? shown.value : null, error, load: retry };
}
