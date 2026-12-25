"use client"

import * as React from "react"
import { CaretLeftIcon } from "@phosphor-icons/react/dist/csr/CaretLeft";
import { CheckIcon } from "@phosphor-icons/react/dist/csr/Check";
import { CaretRightIcon } from "@phosphor-icons/react/dist/csr/CaretRight";
import { DropdownMenu as DropdownMenuPrimitive } from "radix-ui"

import {
  assignRef,
  OverlayPortalContext,
  useOverlayPortalContext,
  useOverlayPortalState,
} from "@/hooks/use-dialog-portal"
import { cn } from "@/lib/utils"
import { OptionBox, optionRow, optionRowFocus } from "@/components/ui/option-row"
import { floatingLayer, WINDOW_MARGIN } from "@/components/ui/surface"

function DropdownMenu({
  modal,
  ...props
}: React.ComponentProps<typeof DropdownMenuPrimitive.Root>) {
  const overlay = useOverlayPortalState()

  return (
    <OverlayPortalContext.Provider value={overlay}>
      <DropdownMenuPrimitive.Root
        data-slot="dropdown-menu"
        {...props}
        modal={modal ?? !overlay.container}
      />
    </OverlayPortalContext.Provider>
  )
}

function DropdownMenuPortal({
  container: explicitContainer,
  ...props
}: React.ComponentProps<typeof DropdownMenuPrimitive.Portal>) {
  const { container: overlayContainer } = useOverlayPortalContext() ?? {}
  const container = explicitContainer ?? overlayContainer

  return (
    <DropdownMenuPrimitive.Portal
      data-slot="dropdown-menu-portal"
      container={container ?? undefined}
      {...props}
    />
  )
}

const DropdownMenuTrigger = React.forwardRef<
  HTMLButtonElement,
  React.ComponentPropsWithoutRef<typeof DropdownMenuPrimitive.Trigger>
>(function DropdownMenuTrigger(props, forwardedRef) {
  const { registerAnchor } = useOverlayPortalContext() ?? {}
  const triggerRef = React.useCallback(
    (node: HTMLButtonElement | null) => {
      registerAnchor?.(node)
      assignRef(forwardedRef, node)
    },
    [forwardedRef, registerAnchor],
  )

  return (
    <DropdownMenuPrimitive.Trigger
      data-slot="dropdown-menu-trigger"
      {...props}
      ref={triggerRef}
    />
  )
})

function DropdownMenuContent({
  className,
  sideOffset = 4,
  collisionPadding = WINDOW_MARGIN,
  ...props
}: React.ComponentProps<typeof DropdownMenuPrimitive.Content>) {
  const { container } = useOverlayPortalContext() ?? {}

  return (
    <DropdownMenuPortal container={container ?? undefined}>
      <DropdownMenuPrimitive.Content
        data-slot="dropdown-menu-content"
        sideOffset={sideOffset}
        collisionPadding={collisionPadding}
        className={cn(
          floatingLayer,
          "max-h-(--radix-dropdown-menu-content-available-height) max-w-(--radix-dropdown-menu-content-available-width) min-w-32 overflow-x-hidden overflow-y-auto p-1",
          className
        )}
        {...props}
      />
    </DropdownMenuPortal>
  )
}

function DropdownMenuGroup({
  ...props
}: React.ComponentProps<typeof DropdownMenuPrimitive.Group>) {
  return (
    <DropdownMenuPrimitive.Group data-slot="dropdown-menu-group" {...props} />
  )
}

function DropdownMenuItem({
  className,
  inset,
  variant = "default",
  ...props
}: React.ComponentProps<typeof DropdownMenuPrimitive.Item> & {
  inset?: boolean
  variant?: "default" | "destructive"
}) {
  return (
    <DropdownMenuPrimitive.Item
      data-slot="dropdown-menu-item"
      data-inset={inset}
      data-variant={variant}
      className={cn(
        optionRow,
        optionRowFocus,
        "data-inset:pl-8 data-[variant=destructive]:text-destructive data-[variant=destructive]:focus:bg-destructive/10 data-[variant=destructive]:focus:text-destructive dark:data-[variant=destructive]:focus:bg-destructive/20 [&_svg:not([class*='text-'])]:text-muted-foreground data-[variant=destructive]:*:[svg]:text-destructive!",
        className
      )}
      {...props}
    />
  )
}

function DropdownMenuCheckboxItem({
  className,
  children,
  checked,
  ...props
}: React.ComponentProps<typeof DropdownMenuPrimitive.CheckboxItem>) {
  return (
    <DropdownMenuPrimitive.CheckboxItem
      data-slot="dropdown-menu-checkbox-item"
      className={cn(
        optionRow,
        optionRowFocus,
        className
      )}
      checked={checked}
      {...props}
    >
      <OptionBox checked={checked === true} />
      {children}
    </DropdownMenuPrimitive.CheckboxItem>
  )
}

function DropdownMenuRadioGroup({
  ...props
}: React.ComponentProps<typeof DropdownMenuPrimitive.RadioGroup>) {
  return (
    <DropdownMenuPrimitive.RadioGroup
      data-slot="dropdown-menu-radio-group"
      {...props}
    />
  )
}

function DropdownMenuRadioItem({
  className,
  children,
  ...props
}: React.ComponentProps<typeof DropdownMenuPrimitive.RadioItem>) {
  return (
    <DropdownMenuPrimitive.RadioItem
      data-slot="dropdown-menu-radio-item"
      className={cn(
        optionRow,
        optionRowFocus,
        "pr-8",
        className
      )}
      {...props}
    >
      {children}
      <DropdownMenuPrimitive.ItemIndicator className="absolute right-2">
        <CheckIcon aria-hidden="true" className="size-4 text-muted-foreground" />
      </DropdownMenuPrimitive.ItemIndicator>
    </DropdownMenuPrimitive.RadioItem>
  )
}

function DropdownMenuLabel({
  className,
  inset,
  ...props
}: React.ComponentProps<typeof DropdownMenuPrimitive.Label> & {
  inset?: boolean
}) {
  return (
    <DropdownMenuPrimitive.Label
      data-slot="dropdown-menu-label"
      data-inset={inset}
      className={cn(
        "px-2 py-1.5 type-label data-inset:pl-8",
        className
      )}
      {...props}
    />
  )
}

function DropdownMenuSeparator({
  className,
  ...props
}: React.ComponentProps<typeof DropdownMenuPrimitive.Separator>) {
  return (
    <DropdownMenuPrimitive.Separator
      data-slot="dropdown-menu-separator"
      className={cn(
        // Groups come and go with permissions and state; a line only ever stands between two.
        "-mx-1 my-1 h-px bg-border first:hidden last:hidden [[data-slot=dropdown-menu-separator]+&]:hidden",
        className
      )}
      {...props}
    />
  )
}

function DropdownMenuSub({
  ...props
}: React.ComponentProps<typeof DropdownMenuPrimitive.Sub>) {
  return <DropdownMenuPrimitive.Sub data-slot="dropdown-menu-sub" {...props} />
}

function DropdownMenuSubTrigger({
  className,
  inset,
  indicatorDirection = "right",
  children,
  ...props
}: React.ComponentProps<typeof DropdownMenuPrimitive.SubTrigger> & {
  inset?: boolean
  indicatorDirection?: "left" | "right"
}) {
  const IndicatorIcon = indicatorDirection === "left" ? CaretLeftIcon : CaretRightIcon

  return (
    <DropdownMenuPrimitive.SubTrigger
      data-slot="dropdown-menu-sub-trigger"
      data-inset={inset}
      className={cn(
        optionRow,
        optionRowFocus,
        "data-inset:pl-8 data-[state=open]:bg-accent data-[state=open]:text-foreground [&_svg:not([class*='text-'])]:text-muted-foreground",
        className
      )}
      {...props}
    >
      {children}
      <IndicatorIcon
        aria-hidden="true"
        className="ml-auto size-3.5 text-muted-foreground/70"
      />
    </DropdownMenuPrimitive.SubTrigger>
  )
}

function DropdownMenuSubContent({
  className,
  collisionPadding = WINDOW_MARGIN,
  ...props
}: React.ComponentProps<typeof DropdownMenuPrimitive.SubContent>) {
  const { container } = useOverlayPortalContext() ?? {}

  return (
    <DropdownMenuPortal container={container ?? undefined}>
      <DropdownMenuPrimitive.SubContent
        data-slot="dropdown-menu-sub-content"
        collisionPadding={collisionPadding}
        className={cn(
          floatingLayer,
          "min-w-32 overflow-hidden p-1",
          className,
        )}
        {...props}
      />
    </DropdownMenuPortal>
  )
}

export {
  DropdownMenu,
  DropdownMenuPortal,
  DropdownMenuTrigger,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuLabel,
  DropdownMenuItem,
  DropdownMenuCheckboxItem,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSeparator,
  DropdownMenuSub,
  DropdownMenuSubTrigger,
  DropdownMenuSubContent,
}
