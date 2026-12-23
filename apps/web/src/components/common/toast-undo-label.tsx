"use client";

import { ShortcutKbd } from "@/components/common/shortcut-hint";

export function ToastUndoLabel({ label }: { label: string }) {
  return (
    <span className="flex items-center justify-center gap-2">
      {label} <ShortcutKbd shortcut="undo" aria-hidden="true" className="pointer-coarse:hidden" />
    </span>
  );
}
