"use client";

import { useLayoutEffect, useRef, useState } from "react";

/**
 * H41: the grid spans the full width on every TV; only height drives scaling. Apply
 * `contentWidthPercent` to the scaled element so `scale()` brings it back to 100%
 * width. Safe only while every label is single-line, so height never depends on width.
 */
export function useFitToViewport(maxScale = 1.4) {
  const containerRef = useRef<HTMLDivElement>(null);
  const contentRef = useRef<HTMLDivElement>(null);
  const [scale, setScale] = useState(1);
  const [containerWidth, setContainerWidth] = useState(0);

  useLayoutEffect(() => {
    const container = containerRef.current;
    const content = contentRef.current;
    if (!container || !content) return;

    let frame = 0;
    const measure = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => {
        const availableHeight = container.clientHeight;
        const naturalHeight = content.offsetHeight;
        setContainerWidth(container.clientWidth);
        if (!naturalHeight) return;
        const next = Math.min(availableHeight / naturalHeight, maxScale);
        setScale(Number.isFinite(next) && next > 0 ? next : 1);
      });
    };

    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(container);
    observer.observe(content);
    return () => {
      cancelAnimationFrame(frame);
      observer.disconnect();
    };
  }, [maxScale]);

  const contentWidthPercent = scale > 0 ? 100 / scale : 100;

  return { containerRef, contentRef, scale, containerWidth, contentWidthPercent };
}
