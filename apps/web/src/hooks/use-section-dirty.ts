"use client";

import { useCallback, useState } from "react";
import { useUnsavedChangesGuard } from "@/hooks/use-unsaved-changes-guard";

/**
 * R011: dirtiness belongs to the open section only and is dropped in the render the
 * section changes, so leaving never inherits a stale flag.
 */
export function useSectionDirty(active: string | null) {
  const [state, setState] = useState<{ section: string | null; dirty: boolean }>({
    section: null,
    dirty: false,
  });
  const [tracked, setTracked] = useState(active);
  if (tracked !== active) {
    setTracked(active);
    setState({ section: null, dirty: false });
  }
  const onDirtyChange = useCallback(
    (dirty: boolean) =>
      setState((prev) =>
        prev.section === active && prev.dirty === dirty ? prev : { section: active, dirty },
      ),
    [active],
  );
  const dirty = state.section === active && state.dirty;
  useUnsavedChangesGuard(dirty, { guardBrowserBack: true });
  return { onDirtyChange, dirty };
}
