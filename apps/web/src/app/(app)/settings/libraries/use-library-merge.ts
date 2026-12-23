"use client";

import { useMemo, useState } from "react";
import type { MergeRequest, MergeValue } from "@/components/common/merge-dialog";

/** H12, H61: the rows picked in a library table and the merge they open. */
export function useLibraryMerge<T extends MergeValue>(
  values: readonly T[],
  merge: (targetId: number, sourceIds: number[]) => Promise<void>,
  reload: () => void,
) {
  const [picked, setPicked] = useState<Set<string>>(new Set());
  const [request, setRequest] = useState<MergeRequest | null>(null);
  // A value merged or deleted elsewhere leaves the selection with its row.
  const ids = useMemo(
    () => new Set(values.map((value) => String(value.id)).filter((id) => picked.has(id))),
    [values, picked],
  );
  const clear = () => setPicked(new Set());
  const open = (requested: number[]) => setRequest({ ids: requested });

  return {
    open,
    toolbar: { count: ids.size, onMerge: () => open([...ids].map(Number)), onClear: clear },
    table: { ids, onChange: setPicked },
    dialog: {
      request,
      onClose: () => setRequest(null),
      values,
      onMerge: async (target: T, sources: readonly T[]) => {
        try {
          await merge(
            target.id,
            sources.map((source) => source.id),
          );
          clear();
        } finally {
          reload();
        }
      },
    },
  };
}
