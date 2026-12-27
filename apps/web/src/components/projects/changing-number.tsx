"use client";

import { useState } from "react";
import { cn } from "@/lib/utils";

/** A figure someone is waiting on: a new value rises into place, the first one is just there. */
export function ChangingNumber({ value, className }: { value: number; className?: string }) {
  const [first] = useState(value);
  const [changed, setChanged] = useState(false);
  if (!changed && value !== first) setChanged(true);
  return (
    <span
      key={value}
      className={cn(
        "tabular-nums",
        changed && "animate-number-change motion-reduce:animate-none",
        className,
      )}
    >
      {value}
    </span>
  );
}
