"use client";

import { useEffect, useRef, useState } from "react";
import type { useServerResource } from "@/hooks/use-server-resource";
import type { MessageKey } from "@/lib/i18n";

/** One endpoint's share of a section that saves several (R011). */
export interface SettingsPart {
  titleKey: MessageKey;
  saveErrorKey: MessageKey;
  loaded: boolean;
  dirty: boolean;
  invalid: boolean;
  save: () => Promise<void>;
  discard: () => void;
}

/**
 * A draft over one settings resource. A live reload replaces it only while the
 * reader has not edited it.
 */
export function useSettingsDraft<S, D>({
  resource,
  toDraft,
  isSame,
  isInvalid,
  write,
  titleKey,
  saveErrorKey,
}: {
  resource: ReturnType<typeof useServerResource<S>>;
  toDraft: (stored: S) => D;
  isSame: (a: D, b: D) => boolean;
  isInvalid: (draft: D) => boolean;
  write: (draft: D) => Promise<S>;
  titleKey: MessageKey;
  saveErrorKey: MessageKey;
}) {
  const [saved, setSaved] = useState<D | null>(null);
  const [draft, setDraft] = useState<D | null>(null);
  const previous = useRef<D | null>(null);
  const convert = useRef({ toDraft, isSame });
  convert.current = { toDraft, isSame };

  useEffect(() => {
    if (!resource.data) return;
    const { toDraft, isSame } = convert.current;
    const before = previous.current;
    const next = toDraft(resource.data);
    setSaved(next);
    previous.current = next;
    setDraft((current) => (current && before && !isSame(before, current) ? current : next));
  }, [resource.data]);

  const part: SettingsPart = {
    titleKey,
    saveErrorKey,
    loaded: draft !== null,
    dirty: saved !== null && draft !== null && !isSame(saved, draft),
    invalid: draft !== null && isInvalid(draft),
    async save() {
      if (!draft) return;
      const stored = await write(draft);
      resource.mutate(stored);
      const next = toDraft(stored);
      setSaved(next);
      previous.current = next;
      setDraft(next);
    },
    discard() {
      setDraft(saved);
    },
  };

  return {
    part,
    draft,
    data: resource.data,
    error: resource.error,
    reload: resource.reload,
    update: (change: (current: D) => D) =>
      setDraft((current) => (current ? change(current) : current)),
  };
}
