"use client";

import { useEffect } from "react";

const LEAVING = [
  "dialog-content",
  "dialog-overlay",
  "alert-dialog-content",
  "alert-dialog-overlay",
  "sheet-content",
  "sheet-overlay",
  "popover-content",
  "dropdown-menu-content",
  "dropdown-menu-sub-content",
  "select-content",
  "combobox-content",
]
  .map((slot) => `[data-slot=${slot}][data-state=closed]`)
  .join(", ");

/**
 * A press cuts every exit short. Until Radix unmounts a layer it still counts that press as one
 * outside it, and would close again what the press has just opened.
 */
export function useExitCutShort() {
  useEffect(() => {
    const cut = () => {
      for (const layer of document.querySelectorAll(LEAVING))
        layer.dispatchEvent(new AnimationEvent("animationend", { animationName: "leaving" }));
    };
    window.addEventListener("pointerdown", cut, true);
    return () => window.removeEventListener("pointerdown", cut, true);
  }, []);
}
