"use client";

import { type ReactNode, useEffect, useRef, useState } from "react";
import { cn } from "@/lib/utils";

const LEAVE_MS = 700;

/**
 * Swaps `children` when `viewKey` changes: the old view slides out to the left while it fades and
 * blurs, the new one slides in from the right, both on one stage so the frame around never moves.
 * Reduced motion swaps instantly.
 */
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
  const [leaving, setLeaving] = useState<ReactNode>(null);
  const [leavingKey, setLeavingKey] = useState<string | null>(null);
  if (current.current.key !== viewKey) {
    const reduced = window.matchMedia?.("(prefers-reduced-motion: reduce)")?.matches;
    if (!reduced) {
      setLeaving(current.current.node);
      setLeavingKey(current.current.key);
    }
    current.current = { key: viewKey, node: children };
  } else {
    current.current.node = children;
  }
  useEffect(() => {
    if (leavingKey === null) return;
    const timer = window.setTimeout(() => {
      setLeaving(null);
      setLeavingKey(null);
    }, LEAVE_MS);
    return () => window.clearTimeout(timer);
  }, [leavingKey]);
  return (
    <div className={cn("relative flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden", className)}>
      {leavingKey !== null && (
        <div
          key={`out-${leavingKey}`}
          aria-hidden="true"
          inert
          className="pointer-events-none absolute inset-0 flex flex-col motion-safe:animate-[tv-view-out_700ms_var(--tv-ease-in-out)_both]"
        >
          {leaving}
        </div>
      )}
      <div
        key={viewKey}
        className="tv-stagger flex min-h-0 flex-1 flex-col motion-safe:animate-[tv-view-slide_800ms_var(--tv-ease-out)_both]"
      >
        {children}
      </div>
    </div>
  );
}
