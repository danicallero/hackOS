"use client"

import * as React from "react"
import { Switch as SwitchPrimitive } from "radix-ui"

import { cn } from "@/lib/utils"

/**
 * Off is an outlined track with a smaller filled knob, on is a filled track: a
 * filled track in both states read as on (docs/ui-standard.md §3, Switch).
 */
function Switch({
  className,
  ...props
}: React.ComponentProps<typeof SwitchPrimitive.Root>) {
  return (
    <SwitchPrimitive.Root
      data-slot="switch"
      className={cn(
        "peer touch-target group/switch relative inline-flex shrink-0 items-center rounded-full border border-transparent shadow-floating transition-[background-color,box-shadow] outline-none forced-colors:focus-visible:outline-solid forced-colors:focus-visible:outline-2 forced-colors:focus-visible:outline-offset-2 forced-colors:focus-visible:outline-[Highlight] focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50 disabled:cursor-not-allowed disabled:opacity-50 h-(--target-min) w-10 data-[state=checked]:bg-primary data-[state=unchecked]:border-input data-[state=unchecked]:bg-transparent data-[state=unchecked]:shadow-none",
        className
      )}
      {...props}
    >
      <SwitchPrimitive.Thumb
        data-slot="switch-thumb"
        className={cn(
          "pointer-events-none block rounded-full ring-0 transition-transform size-5 data-[state=checked]:translate-x-4 data-[state=checked]:bg-background data-[state=unchecked]:translate-x-0.5 data-[state=unchecked]:scale-75 data-[state=unchecked]:bg-input dark:data-[state=checked]:bg-primary-foreground"
        )}
      />
    </SwitchPrimitive.Root>
  )
}

export { Switch }
