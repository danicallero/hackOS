"use client";

import { useLayoutEffect, useRef, useState } from "react";

/**
 * Scaling off the short side keeps a portrait totem (1080x1920) at 1x instead of
 * the 0.56 that `min(w/1920, h/1080)` would give.
 */
const TV_DESIGN_SHORT_SIDE = 1080;
const MIN_SCALE = 0.45;
const MAX_SCALE = 3;

/**
 * H41: venue screens cannot be scrolled or zoomed, so one factor becomes the root
 * font size and views size in `em`. Not `scale()`, which changes layout width after
 * measurement and feeds back into wrapping text.
 */
export function useTvScale() {
  const ref = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState({ width: 0, height: 0 });

  useLayoutEffect(() => {
    const element = ref.current;
    if (!element) return;
    const measure = () => setSize({ width: element.clientWidth, height: element.clientHeight });
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(element);
    return () => observer.disconnect();
  }, []);

  const raw = size.width ? Math.min(size.width, size.height) / TV_DESIGN_SHORT_SIDE : 1;
  const scale = Math.min(MAX_SCALE, Math.max(MIN_SCALE, raw));

  return {
    ref,
    scale,
    width: size.width,
    height: size.height,
    portrait: size.height > size.width,
  };
}
