"use client"

import * as React from "react"
import { Dialog as DialogPrimitive } from "radix-ui"

import { useFocusRestore } from "@/components/ui/use-focus-restore"
import { cn } from "@/lib/utils"
import { Button } from "@/components/ui/button"
import {
  closestMatches,
  type DismissGuard,
  fadingScrimClass,
  OverlayClose,
  scrimClass,
  useDismissGuard,
  useOutsideGuard,
} from "@/components/ui/overlay-guard"
import { overlayVariants } from "@/components/ui/surface"
import { useLocale } from "@/lib/i18n"

function Dialog({
  ...props
}: React.ComponentProps<typeof DialogPrimitive.Root>) {
  return <DialogPrimitive.Root data-slot="dialog" {...props} />
}

function DialogTrigger({
  ...props
}: React.ComponentProps<typeof DialogPrimitive.Trigger>) {
  return <DialogPrimitive.Trigger data-slot="dialog-trigger" {...props} />
}

function DialogPortal({
  ...props
}: React.ComponentProps<typeof DialogPrimitive.Portal>) {
  return <DialogPrimitive.Portal data-slot="dialog-portal" {...props} />
}

function DialogOverlay({
  className,
  ...props
}: React.ComponentProps<typeof DialogPrimitive.Overlay>) {
  return (
    <DialogPrimitive.Overlay
      data-slot="dialog-overlay"
      className={cn(fadingScrimClass, className)}
      {...props}
    />
  )
}

function DialogContent({
  className,
  children,
  showCloseButton = true,
  floatingContent,
  floatingFocus = true,
  instant = false,
  onInteractOutside,
  onPointerDownOutside,
  onFocusOutside,
  onOpenAutoFocus,
  onCloseAutoFocus,
  pending,
  dirty,
  onInput,
  onEscapeKeyDown,
  ...props
}: React.ComponentProps<typeof DialogPrimitive.Content> & {
  showCloseButton?: boolean
  floatingContent?: React.ReactNode
  floatingFocus?: boolean
  /** For what a shortcut opens many times a day. */
  instant?: boolean
} & DismissGuard) {
  const focusRestore = useFocusRestore({ onOpenAutoFocus, onCloseAutoFocus })
  const dismiss = useDismissGuard({ pending, dirty, onInput, onEscapeKeyDown })
  const isFloatingTarget = (target: EventTarget | null) =>
    closestMatches(target, "[data-dialog-floating], [data-sileo-viewport], [data-hackos-toast-close]")
  // H13: without the modal trap, focus can fall behind the dialog on its own (live
  // refresh, restored focus); that must not dismiss it.
  const outsideGuard = useOutsideGuard({
    guardTarget: (target) => Boolean(floatingContent) && isFloatingTarget(target),
    guardFocus: (target) =>
      Boolean(floatingContent) && (floatingFocus || isFloatingTarget(target)),
    keepOpen: dismiss.keepOpen,
    onInteractOutside,
    onPointerDownOutside,
    onFocusOutside,
  })

  return (
    <DialogPortal data-slot="dialog-portal">
      <DialogOverlay className={instant ? "animate-none!" : undefined} />
      {floatingContent && floatingFocus && (
        <div
          data-slot="dialog-floating-overlay"
          aria-hidden="true"
          className={scrimClass}
        />
      )}
      <DialogPrimitive.Content
        data-slot="dialog-content"
        className={cn(
          overlayVariants({ elevation: "modal" }),
          "fixed inset-0 z-overlay m-auto flex h-fit max-h-[calc(100dvh-2rem)] w-full max-w-[calc(100%-2rem)] flex-col gap-4 overflow-visible border-border bg-popover p-(--inset-overlay) data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=closed]:zoom-out-95 data-[state=open]:animate-in data-[state=open]:fade-in-0 data-[state=open]:zoom-in-95 motion-reduce:transition-none! motion-reduce:animate-none! sm:max-w-lg",
          instant && "animate-none!",
          className
        )}
        {...dismiss.contentProps}
        {...outsideGuard}
        {...focusRestore}
        {...props}
      >
        <div
          data-slot="dialog-portal-container"
          className="pointer-events-none fixed inset-0 z-overlay"
        />
        {children}
        {showCloseButton && <OverlayClose slot="dialog-close" disabled={pending} />}
      </DialogPrimitive.Content>
      {floatingContent}
    </DialogPortal>
  )
}

function DialogHeader({ className, ...props }: React.ComponentProps<"div">) {
  return (
    <div
      data-slot="dialog-header"
      className={cn("flex flex-col gap-2 text-center sm:text-left", className)}
      {...props}
    />
  )
}

function DialogFooter({
  className,
  showCloseButton = false,
  children,
  ...props
}: React.ComponentProps<"div"> & {
  showCloseButton?: boolean
}) {
  const { t } = useLocale()
  return (
    <div
      data-slot="dialog-footer"
      className={cn(
        "flex flex-col gap-2 sm:flex-row sm:justify-end",
        className
      )}
      {...props}
    >
      {children}
      {showCloseButton && (
        <DialogPrimitive.Close asChild>
          <Button variant="outline">{t("close")}</Button>
        </DialogPrimitive.Close>
      )}
    </div>
  )
}

function DialogTitle({
  className,
  ...props
}: React.ComponentProps<typeof DialogPrimitive.Title>) {
  return (
    <DialogPrimitive.Title
      data-slot="dialog-title"
      className={cn("type-section-title text-balance", className)}
      {...props}
    />
  )
}

function DialogDescription({
  className,
  ...props
}: React.ComponentProps<typeof DialogPrimitive.Description>) {
  return (
    <DialogPrimitive.Description
      data-slot="dialog-description"
      className={cn("text-pretty text-sm text-muted-foreground", className)}
      {...props}
    />
  )
}

export {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogPortal,
  DialogTitle,
  DialogTrigger,
}
