"use client";

import { useRef, useState } from "react";

/** Why the last save failed, until the next edit or attempt. `edits` must change identity when edited. */
export function useSaveError(edits: unknown) {
  const latest = useRef(edits);
  latest.current = edits;
  const [failure, setFailure] = useState<{ reason: string; edits: unknown } | null>(null);
  return {
    saveError: failure && Object.is(failure.edits, edits) ? failure.reason : null,
    failSave: (reason: string) => setFailure({ reason, edits: latest.current }),
    clearSaveError: () => setFailure(null),
  };
}
