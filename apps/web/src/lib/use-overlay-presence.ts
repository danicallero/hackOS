"use client";

import { useRef, useState } from "react";

interface OverlayPresence<T> {
  open: boolean;
  /** Stays the last subject while the overlay leaves. */
  value: T | null;
  /** Changes on every opening, so each starts from a fresh form. */
  key: number;
}

/**
 * docs/design/ui-standard.md §5: `{item && <Modal open />}` would skip the exit animation.
 * Use `{presence.value && <Modal key={presence.key} open={presence.open} … />}`.
 */
export function useOverlayPresence<T>(subject: T | null | undefined | false): OverlayPresence<T> {
  const open = Boolean(subject);
  const last = useRef<T | null>(null);
  const [opening, setOpening] = useState({ open, key: 0 });
  if (open !== opening.open) setOpening({ open, key: open ? opening.key + 1 : opening.key });
  // Writing the ref during render is safe: it only paints the closing subject.
  if (open) last.current = subject as T;
  return { open, value: open ? (subject as T) : last.current, key: opening.key };
}
