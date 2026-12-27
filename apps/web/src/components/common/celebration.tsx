"use client";

import { useEffect, useRef } from "react";
import { createPortal } from "react-dom";
import { ConfettiBurst } from "@/components/common/confetti";
import { EmptyArt } from "@/components/common/empty-art";

/** Where `celebration` in drawings.css starts to fade out. */
const FADE_OUT_AT = 0.89;

/** H12, H20: takes over the screen for a moment and leaves by itself; any click or key skips it. */
export function Celebration({
  art = "party",
  title,
  description,
  onDone,
}: {
  art?: "party" | "ship";
  title: string;
  description?: string;
  onDone: () => void;
}) {
  const root = useRef<HTMLDivElement>(null);

  useEffect(() => {
    // The click that opened this is still bubbling when the listeners are added.
    const openedAt = performance.now();
    function skip(event: Event) {
      if (event.timeStamp <= openedAt) return;
      const animation = root.current?.getAnimations()[0];
      const duration = Number(animation?.effect?.getComputedTiming().duration);
      if (animation && Number(animation.currentTime) < duration * FADE_OUT_AT)
        animation.currentTime = duration * FADE_OUT_AT;
    }
    window.addEventListener("click", skip);
    window.addEventListener("keydown", skip);
    return () => {
      window.removeEventListener("click", skip);
      window.removeEventListener("keydown", skip);
    };
  }, []);

  return createPortal(
    <div
      ref={root}
      role="status"
      className="celebration fixed inset-0 z-docked flex flex-col items-center justify-center gap-4 overflow-hidden bg-background p-6 text-center"
      onAnimationEnd={(event) => {
        if (event.target === event.currentTarget) onDone();
      }}
    >
      <div className="relative">
        <ConfettiBurst />
        <EmptyArt kind={art} className="celebration-art relative h-56 w-80" />
      </div>
      <div className="celebration-title relative space-y-1">
        <p className="type-page-title text-balance">{title}</p>
        {description && <p className="text-muted-foreground text-balance">{description}</p>}
      </div>
    </div>,
    document.body,
  );
}
