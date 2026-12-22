"use client"

import * as React from "react"
import { Progress as ProgressPrimitive } from "radix-ui"

import { cn } from "@/lib/utils"

const DEFAULT_MAX = 100

function Progress({
  className,
  value,
  max = DEFAULT_MAX,
  ...props
}: React.ComponentProps<typeof ProgressPrimitive.Root>) {
  const determinate = typeof value === "number"
  const percent = determinate ? Math.min(100, Math.max(0, (value / max) * 100)) : 0

  return (
    <ProgressPrimitive.Root
      data-slot="progress"
      value={value}
      max={max}
      className={cn(
        "relative h-2 w-full overflow-hidden rounded-full bg-primary/20",
        className
      )}
      {...props}
    >
      <ProgressPrimitive.Indicator
        data-slot="progress-indicator"
        className={cn(
          "h-full bg-primary",
          determinate
            ? "w-full flex-1 transition-[transform] motion-reduce:transition-none"
            : "w-1/3 motion-safe:animate-progress-indeterminate"
        )}
        style={determinate ? { transform: `translateX(-${100 - percent}%)` } : undefined}
      />
    </ProgressPrimitive.Root>
  )
}

export { Progress }
