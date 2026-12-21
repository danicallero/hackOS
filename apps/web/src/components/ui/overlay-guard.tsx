"use client"

import * as React from "react"
import { XIcon } from "@phosphor-icons/react/dist/csr/X"
import { Dialog as DialogPrimitive } from "radix-ui"

import { buttonVariants } from "@/components/ui/button"
import { useLocale } from "@/lib/i18n"
import { cn } from "@/lib/utils"

/** Icon-button treatment shared by an overlay's close button and other
 *  icon-only controls placed in its header (e.g. prev/next paging). */
export const overlayIconButtonClass = cn(
  buttonVariants({ variant: "ghost", size: "icon" }),
  "text-muted-foreground data-[state=open]:bg-accent data-[state=open]:text-foreground",
)

/** The corner close button of Dialog and Sheet. */
export function OverlayClose({ slot, className }: { slot: string; className?: string }) {
  const { t } = useLocale()
  return (
    <DialogPrimitive.Close
      data-slot={slot}
      className={cn(overlayIconButtonClass, "absolute top-3 right-3 z-raised", className)}
      title={t("close")}
    >
      <XIcon aria-hidden="true" />
      <span className="sr-only">{t("close")}</span>
    </DialogPrimitive.Close>
  )
}

type ContentProps = React.ComponentProps<typeof DialogPrimitive.Content>

/**
 * Keeps portaled neighbours (toasts, confirmations, detached panels) from
 * reading as an outside dismissal. `guardFocus` defaults to `guardTarget`.
 */
export function useOutsideGuard({
  guardTarget,
  guardFocus,
  onInteractOutside,
  onPointerDownOutside,
  onFocusOutside,
}: {
  guardTarget: (target: EventTarget | null) => boolean
  guardFocus?: (target: EventTarget | null) => boolean
} & Pick<ContentProps, "onInteractOutside" | "onPointerDownOutside" | "onFocusOutside">) {
  const focusGuard = guardFocus ?? guardTarget
  return {
    onInteractOutside: (event: Parameters<NonNullable<ContentProps["onInteractOutside"]>>[0]) => {
      if (guardTarget(event.target)) event.preventDefault()
      onInteractOutside?.(event)
    },
    onPointerDownOutside: (
      event: Parameters<NonNullable<ContentProps["onPointerDownOutside"]>>[0],
    ) => {
      if (guardTarget(event.target)) event.preventDefault()
      onPointerDownOutside?.(event)
    },
    onFocusOutside: (event: Parameters<NonNullable<ContentProps["onFocusOutside"]>>[0]) => {
      if (focusGuard(event.target)) event.preventDefault()
      onFocusOutside?.(event)
    },
  }
}

export function closestMatches(target: EventTarget | null, selector: string) {
  return target instanceof Element && Boolean(target.closest(selector))
}
