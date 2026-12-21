"use client";

import { useCallback, useState } from "react";
import { useUnsavedChangesGuard } from "@/hooks/use-unsaved-changes-guard";

/**
 * The unsaved state of a settings page's open section (R011). It belongs to
 * that section only, so it is dropped in the same render the section changes
 * and leaving can never inherit a stale flag; links, browser Back and unload
 * out of a dirty section are confirmed.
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
