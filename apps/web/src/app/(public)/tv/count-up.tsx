"use client";
import { useEffect, useRef, useState } from "react";
import { FixedDigits } from "@/components/common/fixed-digits";

const COUNT_MS = 900;

/** Eases from the figure on screen to the new one so a change is seen arriving, not swapped. */
export function CountUp({
  value,
  format = String,
  className,
}: {
  value: number;
  format?: (value: number) => string;
  className?: string;
}) {
  const [shown, setShown] = useState(value);
  const from = useRef(value);
  useEffect(() => {
    const start = from.current;
    if (start === value || window.matchMedia?.("(prefers-reduced-motion: reduce)")?.matches) {
      from.current = value;
      setShown(value);
      return;
    }
    const began = performance.now();
    let frame = 0;
    const step = (time: number) => {
      const progress = Math.min(1, (time - began) / COUNT_MS);
      const eased = 1 - (1 - progress) ** 3;
      const current = Math.round(start + (value - start) * eased);
      from.current = current;
      setShown(current);
      if (progress < 1) frame = requestAnimationFrame(step);
    };
    frame = requestAnimationFrame(step);
    return () => cancelAnimationFrame(frame);
  }, [value]);
  return <FixedDigits text={format(shown)} className={className} />;
}
