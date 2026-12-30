"use client";

import { CAMPAIGN_FORMATS } from "@hackos/shared/campaign-render";
import { useEffect, useRef, useState } from "react";
import { cn } from "@/lib/utils";
import type { ShownPiece } from "./use-piece-preview";

/** The last piece stays in sight until the next has its letters, so writing never flashes. */
export function useSettledPiece(piece: ShownPiece | null) {
  const [settled, setSettled] = useState<ShownPiece | null>(null);
  const shown = settled ?? piece;
  const frames = [settled, piece].filter(
    (frame, index, all) =>
      frame !== null && all.findIndex((one) => one?.key === frame.key) === index,
  ) as ShownPiece[];
  return { shown, frames, onSettled: setSettled };
}

/** The pages the render worker drew, at the scale of whoever holds them. */
export function PieceFrames({
  frames,
  shown,
  scale,
  title,
  adjust,
  onSettled,
}: {
  frames: readonly ShownPiece[];
  shown: ShownPiece | null;
  scale: number;
  title: string;
  /** Changes the page after it is drawn. */
  adjust?: (page: Document) => void;
  onSettled: (piece: ShownPiece) => void;
}) {
  return frames.map((frame) => (
    <PieceFrame
      key={frame.key}
      piece={frame}
      scale={scale}
      title={title}
      isShown={frame.key === shown?.key}
      adjust={adjust}
      onSettled={() => onSettled(frame)}
    />
  ));
}

function PieceFrame({
  piece: { html, stillAtSeconds, format },
  scale,
  title,
  isShown,
  adjust,
  onSettled,
}: {
  piece: ShownPiece;
  scale: number;
  title: string;
  isShown: boolean;
  adjust?: (page: Document) => void;
  onSettled: () => void;
}) {
  const { width, height } = CAMPAIGN_FORMATS[format];
  const frame = useRef<HTMLIFrameElement>(null);
  const latest = useRef(adjust);
  latest.current = adjust;
  useEffect(() => {
    const page = frame.current?.contentDocument;
    if (page) adjust?.(page);
  }, [adjust]);

  async function settle(page: Document | null) {
    await page?.fonts?.ready;
    for (const animation of page?.getAnimations?.() ?? []) {
      animation.pause();
      animation.currentTime = stillAtSeconds * 1000;
    }
    // It can have changed while this one was being drawn.
    if (page) latest.current?.(page);
    onSettled();
  }

  return (
    <iframe
      ref={frame}
      title={title}
      // No scripts. This page has to reach the animations to stop them, hence the origin.
      sandbox="allow-same-origin"
      referrerPolicy="no-referrer"
      srcDoc={html}
      width={width}
      height={height}
      tabIndex={-1}
      aria-hidden={!isShown || undefined}
      onLoad={(event) => void settle(event.currentTarget.contentDocument)}
      className={cn(
        "pointer-events-none absolute top-0 left-0 max-w-none origin-top-left border-0",
        !isShown && "invisible",
      )}
      style={{ transform: `scale(${scale})` }}
    />
  );
}
