"use client";

import { useRef, useState } from "react";

interface OverlayPresence<T> {
  /** Pass to the overlay's `open`. */
  open: boolean;
  /** The subject to render: the current one, or the last one while the overlay leaves. */
  value: T | null;
  /** Pass as `key`: changes on every opening, so each opening starts from a fresh form. */
  key: number;
}

/**
 * docs/ui-standard.md §5: an overlay stays mounted while it leaves, so its
 * exit animation runs. `{item && <Modal open />}` removes it at once.
 * Use `{presence.value && <Modal key={presence.key} open={presence.open} … />}`.
 */
export function useOverlayPresence<T>(subject: T | null | undefined | false): OverlayPresence<T> {
  const open = Boolean(subject);
  const last = useRef<T | null>(null);
  const [opening, setOpening] = useState({ open, key: 0 });
  if (open !== opening.open) setOpening({ open, key: open ? opening.key + 1 : opening.key });
  // The ref only keeps the closing subject painted during the exit; it never drives a render.
  if (open) last.current = subject as T;
  return { open, value: open ? (subject as T) : last.current, key: opening.key };
}
