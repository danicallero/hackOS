"use client";

import { useMemo, useState } from "react";
import { useDuplicateReview } from "@/hooks/use-duplicate-review";
import type { MergeRequest, MergeValue } from "@/lib/library-merge";

/** H12, H61: the rows picked in a library table and the merge they open. */
export function useLibraryMerge<T extends MergeValue>(
  path: string,
  loaded: readonly T[] | null,
  merge: (targetId: number, sourceIds: number[]) => Promise<void>,
  reload: () => void,
) {
  const values = useMemo(() => loaded ?? [], [loaded]);
  const duplicates = useDuplicateReview(path, loaded, reload);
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
    duplicates,
    toolbar: { count: ids.size, onMerge: () => open([...ids].map(Number)), onClear: clear },
    table: { ids, onChange: setPicked },
    dialog: {
      request: duplicates.request ?? request,
      review: duplicates.review,
      onClose: () => {
        setRequest(null);
        duplicates.close();
      },
      values,
      onMerge: async (target: T, sources: readonly T[]) => {
        try {
          const sourceIds = sources.map((source) => source.id);
          await merge(target.id, sourceIds);
          clear();
          if (duplicates.request) duplicates.onMerged(sourceIds);
        } finally {
          reload();
        }
      },
    },
  };
}
