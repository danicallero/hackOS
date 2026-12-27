"use client"

import * as React from "react"
import { cva, type VariantProps } from "class-variance-authority"
import { Progress as ProgressPrimitive } from "radix-ui"

import { cn } from "@/lib/utils"

const DEFAULT_MAX = 100

/** The one track of every bar: progress, level, or a split drawn in segments. */
const barTrack = cva("block w-full overflow-hidden rounded-full bg-border", {
  variants: { size: { default: "h-2", thin: "h-1" } },
  defaultVariants: { size: "default" },
})

type BarSize = NonNullable<VariantProps<typeof barTrack>["size"]>

const TONES = { default: "bg-primary", warning: "bg-warning", danger: "bg-destructive" } as const

function Progress({
  className,
  value,
  max = DEFAULT_MAX,
  size,
  tone = "default",
  ...props
}: React.ComponentProps<typeof ProgressPrimitive.Root> & {
  size?: BarSize
  tone?: keyof typeof TONES
}) {
  const determinate = typeof value === "number"
  const percent = determinate ? Math.min(100, Math.max(0, (value / max) * 100)) : 0

  return (
    <ProgressPrimitive.Root
      data-slot="progress"
      value={value}
      max={max}
      className={cn(barTrack({ size }), "relative", className)}
      {...props}
    >
      <ProgressPrimitive.Indicator
        data-slot="progress-indicator"
        className={cn(
          "h-full",
          TONES[tone],
          determinate
            ? "w-full flex-1 transition-transform duration-(--motion-slow) ease-(--ease-move)"
            : "w-1/3 motion-safe:animate-progress-indeterminate"
        )}
        style={determinate ? { transform: `translateX(-${100 - percent}%)` } : undefined}
      />
    </ProgressPrimitive.Root>
  )
}

export { type BarSize, barTrack, Progress }
