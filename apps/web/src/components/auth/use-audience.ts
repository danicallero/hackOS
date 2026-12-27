"use client";

import { type RefObject, useEffect, useState } from "react";
import type { Eyes } from "@/components/common/emilia";

/** The mascots watch whoever fills in the form, except at a hidden password. */

/** After the last key they steal one quick look. */
const PEEK_AFTER_MS = 2_200;
const PEEK_MS = 900;
const FIELD = "input, textarea, select, [role=combobox]";

const hiddenPassword = (element: unknown): element is HTMLInputElement =>
  element instanceof HTMLInputElement && element.type === "password";

/** Turns every `[data-look]` inside `root` towards the focused field. */
function lookAt(root: HTMLElement, field: Element | null) {
  for (const gaze of root.querySelectorAll("[data-look]")) {
    if (!field) {
      gaze.removeAttribute("transform");
      continue;
    }
    const from = gaze.getBoundingClientRect();
    const to = field.getBoundingClientRect();
    const dx = to.left + to.width / 2 - (from.left + from.width / 2);
    const dy = to.top + to.height / 2 - (from.top + from.height / 2);
    const far = Math.hypot(dx, dy) || 1;
    const side = gaze.closest("[data-facing=right]") ? -1 : 1;
    gaze.setAttribute("transform", `translate(${(dx / far) * side * 3} ${(dy / far) * 2.5})`);
  }
}

export function useAudience(root: RefObject<HTMLElement | null>) {
  const [field, setField] = useState<Element | null>(null);
  const [eyes, setEyes] = useState<Eyes>("open");

  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    const settle = () => {
      clearTimeout(timer);
      const active = document.activeElement;
      const next = active?.matches(FIELD) ? active : null;
      setField(next);
      if (root.current) lookAt(root.current, hiddenPassword(next) ? null : next);
      if (!hiddenPassword(next)) return setEyes("open");
      setEyes("closed");
      if (next.value === "") return;
      timer = setTimeout(() => {
        setEyes("peek");
        timer = setTimeout(() => setEyes("closed"), PEEK_MS);
      }, PEEK_AFTER_MS);
    };
    // Focus moves, and the reveal button changes the field's type, after their events.
    const settleSoon = () => requestAnimationFrame(settle);
    settle();
    const events = ["focusin", "focusout", "click"] as const;
    for (const event of events) document.addEventListener(event, settleSoon);
    document.addEventListener("input", settle);
    return () => {
      clearTimeout(timer);
      for (const event of events) document.removeEventListener(event, settleSoon);
      document.removeEventListener("input", settle);
    };
  }, [root]);

  return { field, eyes };
}
