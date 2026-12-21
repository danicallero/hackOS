import { HeldList, type HeldView } from "@hackos/shared/held-list";
import { useCallback, useReducer, useState } from "react";

/** H50, H55: the mobile side of `HeldList`; see it for what stays and for how long. */
export function useHeldList<T extends object>(
  items: readonly T[],
  keyOf: (item: T) => string | number,
  view: HeldView<T>,
) {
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
