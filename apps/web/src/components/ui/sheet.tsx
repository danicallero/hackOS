"use client"

import * as React from "react"
import { Dialog as SheetPrimitive } from "radix-ui"

import { useFocusRestore } from "@/components/ui/use-focus-restore"
import { cn } from "@/lib/utils"
import {
  closestMatches,
  type DismissGuard,
  fadingScrimClass,
  OverlayClose,
  useDismissGuard,
  useOutsideGuard,
} from "@/components/ui/overlay-guard"

function Sheet({ ...props }: React.ComponentProps<typeof SheetPrimitive.Root>) {
  return <SheetPrimitive.Root data-slot="sheet" {...props} />
}

function SheetTrigger({
  ...props
}: React.ComponentProps<typeof SheetPrimitive.Trigger>) {
  return <SheetPrimitive.Trigger data-slot="sheet-trigger" {...props} />
}

function SheetClose({ ...props }: React.ComponentProps<typeof SheetPrimitive.Close>) {
  return <SheetPrimitive.Close data-slot="sheet-dismiss" {...props} />
}

function SheetPortal({
  ...props
}: React.ComponentProps<typeof SheetPrimitive.Portal>) {
  return <SheetPrimitive.Portal data-slot="sheet-portal" {...props} />
}

function SheetOverlay({
  className,
  ...props
}: React.ComponentProps<typeof SheetPrimitive.Overlay>) {
  return (
    <SheetPrimitive.Overlay
      data-slot="sheet-overlay"
      className={cn(fadingScrimClass, className)}
      {...props}
    />
  )
}

function SheetContent({
  className,
  children,
  side = "right",
  showCloseButton = true,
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
}: React.ComponentProps<typeof SheetPrimitive.Content> & {
  side?: "right" | "left"
  showCloseButton?: boolean
} & DismissGuard) {
  const focusRestore = useFocusRestore({ onOpenAutoFocus, onCloseAutoFocus })
  const dismiss = useDismissGuard({ pending, dirty, onInput, onEscapeKeyDown })
  // The unsaved-changes alert (#1180) is portaled outside this sheet; clicking it
  // must not ask to dismiss again.
  const outsideGuard = useOutsideGuard({
    guardTarget: (target) =>
      closestMatches(
        target,
        "[data-sileo-viewport], [data-hackos-toast-close], [data-slot=alert-dialog-content]",
      ),
    keepOpen: dismiss.keepOpen,
    onInteractOutside,
    onPointerDownOutside,
    onFocusOutside,
  })
  return (
    <SheetPortal>
      <SheetOverlay />
      <SheetPrimitive.Content
        data-slot="sheet-content"
        className={cn(
          "fixed z-overlay flex flex-col gap-4 border-border bg-popover shadow-overlay data-[state=closed]:animate-out data-[state=open]:animate-in motion-reduce:transition-none! motion-reduce:animate-none!",
          side === "right" &&
            "inset-y-0 right-0 h-dvh w-full sm:w-[min(var(--editor-width),calc(100vw-1.5rem))] border-l data-[state=closed]:slide-out-to-right data-[state=open]:slide-in-from-right sm:inset-y-3 sm:right-3 sm:h-[calc(100dvh-1.5rem)] sm:rounded-overlay sm:border",
          side === "left" &&
            "inset-y-0 left-0 h-dvh w-full sm:w-[min(var(--editor-width),calc(100vw-1.5rem))] border-r data-[state=closed]:slide-out-to-left data-[state=open]:slide-in-from-left sm:inset-y-3 sm:left-3 sm:h-[calc(100dvh-1.5rem)] sm:rounded-overlay sm:border",
          className
        )}
        {...dismiss.contentProps}
        {...outsideGuard}
        {...focusRestore}
        {...props}
      >
        <div
          data-slot="sheet-portal-container"
          className="pointer-events-none fixed inset-0 z-overlay"
        />
        {children}
        {showCloseButton && <OverlayClose slot="sheet-close" disabled={pending} />}
      </SheetPrimitive.Content>
    </SheetPortal>
  )
}

function SheetHeader({ className, ...props }: React.ComponentProps<"div">) {
  return (
    <div
      data-slot="sheet-header"
      className={cn("flex flex-col gap-2 p-(--inset-overlay)", className)}
      {...props}
    />
  )
}

function SheetFooter({ className, ...props }: React.ComponentProps<"div">) {
  return (
    <div
      data-slot="sheet-footer"
      className={cn("mt-auto flex flex-col gap-2 p-(--inset-overlay)", className)}
      {...props}
    />
  )
}

function SheetTitle({
  className,
  ...props
}: React.ComponentProps<typeof SheetPrimitive.Title>) {
  return (
    <SheetPrimitive.Title
      data-slot="sheet-title"
      className={cn("type-section-title text-foreground", className)}
      {...props}
    />
  )
}

function SheetDescription({
  className,
  ...props
}: React.ComponentProps<typeof SheetPrimitive.Description>) {
  return (
    <SheetPrimitive.Description
      data-slot="sheet-description"
      className={cn("text-sm text-muted-foreground", className)}
      {...props}
    />
  )
}

export {
  Sheet,
  SheetClose,
  SheetTrigger,
  SheetContent,
  SheetHeader,
  SheetFooter,
  SheetTitle,
  SheetDescription,
}
