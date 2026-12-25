"use client";

import { useEffect, useRef, useState } from "react";
import { useUnsavedChangesGuard } from "@/hooks/use-unsaved-changes-guard";

/**
 * Leaving the page asks first while a draft is open. The click that leaves also saves, so a first
 * save on its way does not ask; after a failed one the draft is at risk and it does.
 */
export function useInlineEditState(value: string) {
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(value);
  const [saving, setSaving] = useState(false);
  const [failed, setFailed] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);
  useUnsavedChangesGuard(editing && draft !== value && (failed || !saving));

  useEffect(() => {
    if (editing) return;
    setDraft(value);
    setFailed(false);
  }, [value, editing]);

  useEffect(() => {
    if (editing) inputRef.current?.focus();
  }, [editing]);

  return { editing, setEditing, draft, setDraft, saving, setSaving, setFailed, inputRef };
}
