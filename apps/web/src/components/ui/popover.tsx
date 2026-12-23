"use client"

import * as React from "react"
import { Popover as PopoverPrimitive } from "radix-ui"

import {
  assignRef,
  OverlayPortalContext,
  useOverlayPortalContext,
  useOverlayPortalState,
} from "@/hooks/use-dialog-portal"
import { cn } from "@/lib/utils"
import { floatingLayer, WINDOW_MARGIN } from "@/components/ui/surface"

function Popover({
  modal,
  ...props
}: React.ComponentProps<typeof PopoverPrimitive.Root>) {
  const overlay = useOverlayPortalState()

  return (
    <OverlayPortalContext.Provider value={overlay}>
      <PopoverPrimitive.Root data-slot="popover" {...props} modal={modal ?? false} />
    </OverlayPortalContext.Provider>
  )
}

const PopoverTrigger = React.forwardRef<
  HTMLButtonElement,
  React.ComponentPropsWithoutRef<typeof PopoverPrimitive.Trigger>
>(function PopoverTrigger(props, forwardedRef) {
  const { registerAnchor } = useOverlayPortalContext() ?? {}
  const triggerRef = React.useCallback(
    (node: HTMLButtonElement | null) => {
      registerAnchor?.(node)
      assignRef(forwardedRef, node)
    },
    [forwardedRef, registerAnchor],
  )

  return <PopoverPrimitive.Trigger data-slot="popover-trigger" {...props} ref={triggerRef} />
})

/** The panel is a dialog to a screen reader, so it needs a name unless it takes another role. */
type PopoverName =
  | { "aria-label": string }
  | { "aria-labelledby": string }
  | { role: Exclude<React.AriaRole, "dialog"> }

function PopoverContent({
  className,
  align = "center",
  sideOffset = 4,
  collisionPadding = WINDOW_MARGIN,
  ...props
}: React.ComponentProps<typeof PopoverPrimitive.Content> & PopoverName) {
  const { container } = useOverlayPortalContext() ?? {}

  return (
    <PopoverPrimitive.Portal container={container ?? undefined}>
      <PopoverPrimitive.Content
        data-slot="popover-content"
        align={align}
        sideOffset={sideOffset}
        collisionPadding={collisionPadding}
        className={cn(
          floatingLayer,
          "w-72 max-w-(--radix-popover-content-available-width) p-(--inset-surface)",
          className
        )}
        {...props}
      />
    </PopoverPrimitive.Portal>
  )
}

function PopoverAnchor({
  ...props
}: React.ComponentProps<typeof PopoverPrimitive.Anchor>) {
  return <PopoverPrimitive.Anchor data-slot="popover-anchor" {...props} />
}

export {
  Popover,
  PopoverTrigger,
  PopoverContent,
  PopoverAnchor,
}
