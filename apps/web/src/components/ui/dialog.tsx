"use client"

import * as React from "react"
import { XIcon } from "@phosphor-icons/react/dist/csr/X";
import { Dialog as DialogPrimitive } from "radix-ui"

import { useFocusRestore } from "@/components/ui/use-focus-restore"
import { cn } from "@/lib/utils"
import { Button, buttonVariants } from "@/components/ui/button"
import { overlayVariants } from "@/components/ui/surface"
import { useLocale } from "@/lib/i18n"

/** Icon-button treatment shared by the dialog's close button and other
 *  icon-only controls placed in the header (e.g. prev/next paging). */
export const dialogIconButtonClass = cn(
  buttonVariants({ variant: "ghost", size: "icon-sm" }),
  "text-muted-foreground data-[state=open]:bg-accent data-[state=open]:text-foreground",
)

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

function DialogClose({
  ...props
}: React.ComponentProps<typeof DialogPrimitive.Close>) {
  return <DialogPrimitive.Close data-slot="dialog-close" {...props} />
}

function DialogOverlay({
  className,
  ...props
}: React.ComponentProps<typeof DialogPrimitive.Overlay>) {
  return (
    <DialogPrimitive.Overlay
      data-slot="dialog-overlay"
      className={cn(
        "fixed inset-0 z-50 bg-black/50 data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=open]:animate-in data-[state=open]:fade-in-0 motion-reduce:transition-none! motion-reduce:animate-none!",
        className
      )}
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
  onInteractOutside,
  onPointerDownOutside,
  onFocusOutside,
  onOpenAutoFocus,
  onCloseAutoFocus,
  ...props
}: React.ComponentProps<typeof DialogPrimitive.Content> & {
  showCloseButton?: boolean
  /** Content that visually escapes the dialog while staying in its portal. */
  floatingContent?: React.ReactNode
  /** Whether the detached content needs to escape Radix's modal focus trap. */
  floatingFocus?: boolean
}) {
  const focusRestore = useFocusRestore({ onOpenAutoFocus, onCloseAutoFocus })
  const { t } = useLocale()
  function isFloatingTarget(target: EventTarget | null) {
    return (
      target instanceof Element &&
      Boolean(
        target.closest("[data-dialog-floating], [data-sileo-viewport], [data-hackos-toast-close]"),
      )
    )
  }

  return (
    <DialogPortal data-slot="dialog-portal">
      <DialogOverlay />
      {floatingContent && floatingFocus && (
        <div
          data-slot="dialog-floating-overlay"
          aria-hidden="true"
          className="fixed inset-0 z-50 bg-black/50"
        />
      )}
      <DialogPrimitive.Content
        data-slot="dialog-content"
        className={cn(
          overlayVariants({ elevation: "modal" }),
          "fixed top-[50%] left-[50%] z-50 flex max-h-[calc(100dvh-2rem)] w-full max-w-[calc(100%-2rem)] translate-x-[-50%] translate-y-[-50%] flex-col gap-4 overflow-visible border-border/60 bg-popover p-6 duration-200 data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=closed]:zoom-out-95 data-[state=open]:animate-in data-[state=open]:fade-in-0 data-[state=open]:zoom-in-95 motion-reduce:transition-none! motion-reduce:animate-none! sm:max-w-lg",
          className
        )}
        onInteractOutside={(event) => {
          if (floatingContent && isFloatingTarget(event.target)) event.preventDefault()
          onInteractOutside?.(event)
        }}
        onPointerDownOutside={(event) => {
          if (floatingContent && isFloatingTarget(event.target)) event.preventDefault()
          onPointerDownOutside?.(event)
        }}
        onFocusOutside={(event) => {
          // H13: without the modal trap, focus can land behind the dialog on
          // its own (a live refresh re-rendering the list, a restored focus);
          // only an explicit click outside, Escape or Close may dismiss it.
          if (floatingContent && (floatingFocus || isFloatingTarget(event.target)))
            event.preventDefault()
          onFocusOutside?.(event)
        }}
        {...focusRestore}
        {...props}
      >
        <div
          data-slot="dialog-portal-container"
          className="pointer-events-none fixed inset-0 z-50"
        />
        {children}
        {showCloseButton && (
          <DialogPrimitive.Close
            data-slot="dialog-close"
            className={cn(dialogIconButtonClass, "absolute top-3 right-3 z-10")}
            title={t("close")}
          >
            <XIcon aria-hidden="true" />
            <span className="sr-only">{t("close")}</span>
          </DialogPrimitive.Close>
        )}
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
        "flex flex-col-reverse gap-2 sm:flex-row sm:justify-end",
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
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogOverlay,
  DialogPortal,
  DialogTitle,
  DialogTrigger,
}
