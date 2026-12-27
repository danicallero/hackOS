"use client";

import { type ReactNode, useEffect, useRef, useState } from "react";
import { motionMs } from "@/lib/motion";
import { cn } from "@/lib/utils";

/** Reduced motion swaps instantly. */
export function ViewTransition({
  viewKey,
  children,
  className,
}: {
  viewKey: string;
  children: ReactNode;
  className?: string;
}) {
  const current = useRef({ key: viewKey, node: children });
  const [leaving, setLeaving] = useState<{ key: string; node: ReactNode } | null>(null);
  if (current.current.key !== viewKey) {
    const reduced = window.matchMedia?.("(prefers-reduced-motion: reduce)")?.matches;
    setLeaving(reduced ? null : current.current);
    current.current = { key: viewKey, node: children };
  } else {
    current.current.node = children;
  }
  const leavingKey = leaving?.key;
  useEffect(() => {
    if (leavingKey === undefined) return;
    const timer = window.setTimeout(() => setLeaving(null), motionMs("--tv-motion-enter"));
    return () => window.clearTimeout(timer);
  }, [leavingKey]);
  const layers = [
    ...(leaving ? [{ ...leaving, out: true }] : []),
    { key: viewKey, node: children, out: false },
  ];
  return (
    <div className={cn("relative flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden", className)}>
      {/* One list keyed by view, so a screen stays the same instance while it leaves. */}
      {layers.map((layer) => (
        <div
          key={layer.key}
          aria-hidden={layer.out || undefined}
          inert={layer.out}
          className={cn(
            "flex flex-col",
            layer.out
              ? "pointer-events-none absolute inset-0 motion-safe:animate-[tv-view-out_var(--tv-motion-enter)_var(--tv-ease-in-out)_both]"
              : "min-h-0 flex-1 motion-safe:animate-[tv-view-slide_var(--tv-motion-move)_var(--tv-ease-out)_both]",
          )}
        >
          {layer.node}
        </div>
      ))}
    </div>
  );
}
