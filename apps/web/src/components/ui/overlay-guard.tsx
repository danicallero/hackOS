"use client"

import * as React from "react"
import { XIcon } from "@phosphor-icons/react/dist/csr/X"
import { Dialog as DialogPrimitive } from "radix-ui"

import { buttonVariants } from "@/components/ui/button"
import { useLocale } from "@/lib/i18n"
import { cn } from "@/lib/utils"

export const overlayIconButtonClass = cn(
  buttonVariants({ variant: "ghost", size: "icon" }),
  "text-muted-foreground data-[state=open]:bg-accent data-[state=open]:text-foreground",
)

export const scrimClass = "fixed inset-0 z-overlay bg-scrim"

export const fadingScrimClass = cn(
  scrimClass,
  "data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=open]:animate-in data-[state=open]:fade-in-0 motion-reduce:transition-none! motion-reduce:animate-none!",
)

export function OverlayClose({
  slot,
  className,
  disabled,
}: {
  slot: string
  className?: string
  disabled?: boolean
}) {
  const { t } = useLocale()
  return (
    <DialogPrimitive.Close
      data-slot={slot}
      disabled={disabled}
      className={cn(overlayIconButtonClass, "absolute top-3 right-3 z-raised", className)}
      title={t("close")}
    >
      <XIcon aria-hidden="true" />
      <span className="sr-only">{t("close")}</span>
    </DialogPrimitive.Close>
  )
}

type ContentProps = React.ComponentProps<typeof DialogPrimitive.Content>

/** What a dialog or panel holds decides what may close it. */
export interface DismissGuard {
  /** Saving: nothing closes it until the save settles. */
  pending?: boolean
  /** Unsaved text: a click outside keeps it open; Escape, close and Cancel still work. */
  dirty?: boolean
}

const TEXT_FIELD =
  "textarea, [contenteditable=true], input:not([type=checkbox], [type=radio], [type=file], [type=range], [type=color], [type=search], [role=combobox])"

/** Typed text counts as unsaved unless the caller says otherwise with `dirty`. */
export function useDismissGuard({
  pending = false,
  dirty,
  onInput,
  onEscapeKeyDown,
}: DismissGuard & Pick<ContentProps, "onInput" | "onEscapeKeyDown">) {
  const typed = React.useRef(false)
  // The dialog can call its dismiss handlers with an earlier render's closure.
  const latest = React.useRef({ pending, dirty, onEscapeKeyDown })
  latest.current = { pending, dirty, onEscapeKeyDown }
  return {
    keepOpen: () => latest.current.pending || (latest.current.dirty ?? typed.current),
    contentProps: {
      onInput: (event: Parameters<NonNullable<ContentProps["onInput"]>>[0]) => {
        // React also bubbles input from dialogs nested in the tree but not in this one's DOM.
        if (
          event.target instanceof Element &&
          event.currentTarget.contains(event.target) &&
          event.target.matches(TEXT_FIELD)
        ) {
          typed.current = true
        }
        onInput?.(event)
      },
      onEscapeKeyDown: (event: KeyboardEvent) => {
        // The first Escape cancels an open inline editor; the overlay closes on the next.
        if (latest.current.pending || closestMatches(event.target, "[data-inline-editor]"))
          event.preventDefault()
        else latest.current.onEscapeKeyDown?.(event)
      },
    },
  }
}

/**
 * Keeps portaled neighbours (toasts, confirmations, detached panels) from
 * reading as an outside dismissal.
 */
export function useOutsideGuard({
  guardTarget,
  guardFocus,
  keepOpen,
  onInteractOutside,
  onPointerDownOutside,
  onFocusOutside,
}: {
  guardTarget: (target: EventTarget | null) => boolean
  guardFocus?: (target: EventTarget | null) => boolean
  keepOpen: () => boolean
} & Pick<ContentProps, "onInteractOutside" | "onPointerDownOutside" | "onFocusOutside">) {
  const focusGuard = guardFocus ?? guardTarget
  return {
    onInteractOutside: (event: Parameters<NonNullable<ContentProps["onInteractOutside"]>>[0]) => {
      if (keepOpen() || guardTarget(event.target)) event.preventDefault()
      onInteractOutside?.(event)
    },
    onPointerDownOutside: (
      event: Parameters<NonNullable<ContentProps["onPointerDownOutside"]>>[0],
    ) => {
      if (keepOpen() || guardTarget(event.target)) event.preventDefault()
      onPointerDownOutside?.(event)
    },
    onFocusOutside: (event: Parameters<NonNullable<ContentProps["onFocusOutside"]>>[0]) => {
      if (keepOpen() || focusGuard(event.target)) event.preventDefault()
      onFocusOutside?.(event)
    },
  }
}

export function closestMatches(target: EventTarget | null, selector: string) {
  return target instanceof Element && Boolean(target.closest(selector))
}
