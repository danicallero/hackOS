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
import { overlayVariants } from "@/components/ui/surface"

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

function PopoverContent({
  className,
  align = "center",
  sideOffset = 4,
  collisionPadding = 8,
  ...props
}: React.ComponentProps<typeof PopoverPrimitive.Content>) {
  const { container } = useOverlayPortalContext() ?? {}

  return (
    <PopoverPrimitive.Portal container={container ?? undefined}>
      <PopoverPrimitive.Content
        data-slot="popover-content"
        align={align}
        sideOffset={sideOffset}
        collisionPadding={collisionPadding}
        className={cn(
          overlayVariants({ elevation: "floating" }),
          "pointer-events-auto z-overlay w-72 max-w-(--radix-popover-content-available-width) origin-(--radix-popover-content-transform-origin) p-4 data-[side=bottom]:slide-in-from-top-2 data-[side=left]:slide-in-from-right-2 data-[side=right]:slide-in-from-left-2 data-[side=top]:slide-in-from-bottom-2 data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=closed]:zoom-out-95 data-[state=open]:animate-in data-[state=open]:fade-in-0 data-[state=open]:zoom-in-95 motion-reduce:animate-none! motion-reduce:transition-none!",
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
