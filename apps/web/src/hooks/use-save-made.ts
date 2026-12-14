"use client";

import { useState } from "react";
import type { SaveState } from "@/lib/save-state";

/**
 * Whether the last save attempted here went through. Loaded data reports
 * "saved" before anyone touches it, which readers take as their own work being
 * stored, so "saved" is only worth showing once this is true (H12, H20, H36).
 */
export function useSaveMade(state: SaveState | "offline" | "conflict"): boolean {
  const [saveMade, setSaveMade] = useState(false);
  const next =
    state === "saving" ? true : state === "error" || state === "conflict" ? false : saveMade;
  if (next !== saveMade) setSaveMade(next);
  return next;
}
