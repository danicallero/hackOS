"use client";

import { useEffect, useRef } from "react";

/**
 * A control disabled while it saves drops its focus to the page. This returns it once the save
 * settles, unless the person has moved on.
 */
export function useRefocusAfterSave(saving: boolean) {
  const control = useRef<HTMLButtonElement>(null);
  const wasSaving = useRef(false);
  useEffect(() => {
    if (wasSaving.current && !saving && document.activeElement === document.body)
      control.current?.focus();
    wasSaving.current = saving;
  }, [saving]);
  return control;
}
