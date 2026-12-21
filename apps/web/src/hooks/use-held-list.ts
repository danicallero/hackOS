"use client";

import { HeldList, type HeldView } from "@hackos/shared/held-list";
import { useCallback, useReducer, useState } from "react";

/**
 * H50, H55 (docs/ui-standard.md §3): the rows of a filtered list, keeping the
 * ones the person is reading or has acted on. See `HeldList`.
 */
export function useHeldList<T extends object>(
  items: readonly T[],
  keyOf: (item: T) => string | number,
  view: HeldView<T>,
) {
  // `HeldList` is mutable: a memoized call would miss `hold` and `release`.
  "use no memo";
  const [list] = useState(() => new HeldList<T>((item) => String(keyOf(item))));
  const [, refresh] = useReducer((version: number) => version + 1, 0);
  const hold = useCallback(
    (item: T) => {
      list.hold(item);
      refresh();
    },
    [list],
  );
  const release = useCallback(
    (key: string | number) => {
      list.release(String(key));
      refresh();
    },
    [list],
  );
  return { items: list.view(items, view) as T[], hold, release };
}
