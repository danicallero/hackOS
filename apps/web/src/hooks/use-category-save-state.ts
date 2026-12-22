"use client";

import { useEffect, useState } from "react";
import type { SaveState } from "@/lib/save-state";

/**
 * Owns only the first edit -> unsaved step; submit handlers set saving, saved and
 * error themselves.
 */
export function useCategorySaveState(
  isDirty: boolean,
  onDirtyChange: (dirty: boolean) => void,
): [SaveState, (state: SaveState) => void] {
  const [state, setState] = useState<SaveState>("saved");

  useEffect(() => {
    onDirtyChange(isDirty);
  }, [isDirty, onDirtyChange]);

  useEffect(() => {
    if (isDirty) setState((prev) => (prev === "saving" ? prev : "unsaved"));
  }, [isDirty]);

  return [state, setState];
}
