"use client";

import { useState } from "react";
import type { SaveState } from "@/lib/save-state";

/**
 * Loaded data reports "saved" before any edit, which reads as the user's own work
 * being stored (H12, H20, H36).
 */
export function useSaveMade(state: SaveState | "offline" | "conflict"): boolean {
  const [saveMade, setSaveMade] = useState(false);
  const next =
    state === "saving" ? true : state === "error" || state === "conflict" ? false : saveMade;
  if (next !== saveMade) setSaveMade(next);
  return next;
}
