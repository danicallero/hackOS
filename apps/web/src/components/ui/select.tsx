"use client"

import * as React from "react"
import { CheckIcon } from "@phosphor-icons/react/dist/csr/Check";
import { CaretDownIcon } from "@phosphor-icons/react/dist/csr/CaretDown";
import { CaretUpIcon } from "@phosphor-icons/react/dist/csr/CaretUp";
import { Select as SelectPrimitive } from "radix-ui"

import {
  assignRef,
  OverlayPortalContext,
  useOverlayPortalContext,
  useOverlayPortalState,
} from "@/hooks/use-dialog-portal"
import { cn } from "@/lib/utils"
import { optionRow, optionRowFocus } from "@/components/ui/option-row"
import { attachedList, floatingLayer, WINDOW_MARGIN } from "@/components/ui/surface"

import { useFieldControlProps } from "./field-context"
import { fieldControl, selectChevron } from "./field-styles"

function Select({
  ...props
}: React.ComponentProps<typeof SelectPrimitive.Root>) {
  const overlay = useOverlayPortalState()

  return (
    <OverlayPortalContext.Provider value={overlay}>
      <SelectPrimitive.Root data-slot="select" {...props} />
    </OverlayPortalContext.Provider>
  )
}

function SelectGroup({
  ...props
}: React.ComponentProps<typeof SelectPrimitive.Group>) {
  return <SelectPrimitive.Group data-slot="select-group" {...props} />
}

function SelectValue({
  ...props
}: React.ComponentProps<typeof SelectPrimitive.Value>) {
  return <SelectPrimitive.Value data-slot="select-value" {...props} />
}

type SelectTriggerProps = React.ComponentPropsWithoutRef<typeof SelectPrimitive.Trigger> & {
  /** `content` opts in to a value that may wrap. */
  size?: "default" | "lg" | "content"
}

const SelectTrigger = React.forwardRef<HTMLButtonElement, SelectTriggerProps>(function SelectTrigger({
  className,
  size = "default",
  children,
  ...props
}, forwardedRef) {
  const { container, registerAnchor } = useOverlayPortalContext() ?? {}
  const fieldProps = useFieldControlProps(props)
  const triggerRef = React.useCallback(
    (node: HTMLButtonElement | null) => {
      registerAnchor?.(node)
      assignRef(forwardedRef, node)
    },
    [forwardedRef, registerAnchor],
  )

  return (
    <SelectPrimitive.Trigger
      data-slot="select-trigger"
      data-size={size}
      className={cn(
        fieldControl,
        "flex w-fit max-w-full min-w-0 items-center justify-between gap-2 px-3 py-1.5 text-left text-sm whitespace-nowrap data-placeholder:text-muted-foreground data-[size=default]:h-control data-[size=lg]:h-control-lg data-[size=content]:h-auto data-[size=content]:min-h-control data-[size=content]:whitespace-normal data-[size=content]:py-2 *:data-[slot=select-value]:min-w-0 *:data-[slot=select-value]:flex-1 *:data-[slot=select-value]:truncate *:data-[slot=select-value]:whitespace-nowrap *:data-[slot=select-value]:has-[>*]:flex *:data-[slot=select-value]:items-center *:data-[slot=select-value]:gap-2 data-[size=content]:*:data-[slot=select-value]:whitespace-normal data-[size=content]:*:data-[slot=select-value]:text-pretty [&_svg]:pointer-events-none [&_svg]:shrink-0 [&_svg:not([class*='size-'])]:size-4 [&_svg:not([class*='text-'])]:text-muted-foreground",
        className
      )}
      {...props}
      {...fieldProps}
      ref={triggerRef}
      // Radix Select's content is a modal DismissableLayer; the trigger must stay
      // targetable while a nested select is open.
      style={container ? { ...props.style, pointerEvents: "auto" } : props.style}
    >
      {children}
      <SelectPrimitive.Icon asChild>
        <CaretDownIcon aria-hidden="true" className={selectChevron} />
      </SelectPrimitive.Icon>
    </SelectPrimitive.Trigger>
  )
})

function SelectContent({
  className,
  children,
  align = "start",
  sideOffset = 4,
  attached = false,
  ...props
}: Omit<React.ComponentProps<typeof SelectPrimitive.Content>, "position"> & {
  /** Joins the list to a frameless trigger; the trigger adds `attachedTrigger`. */
  attached?: boolean
}) {
  const { container } = useOverlayPortalContext() ?? {}
  return (
    <SelectPrimitive.Portal container={container ?? undefined}>
      <SelectPrimitive.Content
        data-slot="select-content"
        className={cn(
          floatingLayer,
          "relative max-h-(--radix-select-content-available-height) max-w-(--radix-select-content-available-width) min-w-(--radix-select-trigger-width) overflow-x-hidden overflow-y-auto",
          attached && [
            attachedList,
            "w-(--radix-select-trigger-width) overflow-visible! [--attached-head:var(--radix-select-trigger-height)]",
          ],
          className
        )}
        position="popper"
        align={align}
        sideOffset={attached ? 0 : sideOffset}
        collisionPadding={WINDOW_MARGIN}
        {...props}
      >
        <SelectScrollUpButton />
        <SelectPrimitive.Viewport
          className="h-(--radix-select-trigger-height) w-full scroll-my-1 p-1"
        >
          {children}
        </SelectPrimitive.Viewport>
        <SelectScrollDownButton />
      </SelectPrimitive.Content>
    </SelectPrimitive.Portal>
  )
}

function SelectLabel({
  className,
  ...props
}: React.ComponentProps<typeof SelectPrimitive.Label>) {
  return (
    <SelectPrimitive.Label
      data-slot="select-label"
      className={cn("px-2 py-1.5 type-meta", className)}
      {...props}
    />
  )
}

function SelectItem({
  className,
  children,
  ...props
}: React.ComponentProps<typeof SelectPrimitive.Item>) {
  return (
    <SelectPrimitive.Item
      data-slot="select-item"
      className={cn(
        optionRow,
        optionRowFocus,
        "w-full pr-8 wrap-anywhere [&_svg:not([class*='text-'])]:text-muted-foreground *:[span]:last:flex *:[span]:last:items-center *:[span]:last:gap-2",
        className
      )}
      {...props}
    >
      <span
        data-slot="select-item-indicator"
        className="absolute right-2 flex size-3.5 items-center justify-center"
      >
        <SelectPrimitive.ItemIndicator>
          <CheckIcon aria-hidden="true" className="size-4" />
        </SelectPrimitive.ItemIndicator>
      </span>
      <SelectPrimitive.ItemText>{children}</SelectPrimitive.ItemText>
    </SelectPrimitive.Item>
  )
}

function SelectScrollUpButton({
  className,
  ...props
}: React.ComponentProps<typeof SelectPrimitive.ScrollUpButton>) {
  return (
    <SelectPrimitive.ScrollUpButton
      data-slot="select-scroll-up-button"
      className={cn(
        "flex cursor-default items-center justify-center py-1",
        className
      )}
      {...props}
    >
      <CaretUpIcon aria-hidden="true" className="size-4" />
    </SelectPrimitive.ScrollUpButton>
  )
}

function SelectScrollDownButton({
  className,
  ...props
}: React.ComponentProps<typeof SelectPrimitive.ScrollDownButton>) {
  return (
    <SelectPrimitive.ScrollDownButton
      data-slot="select-scroll-down-button"
      className={cn(
        "flex cursor-default items-center justify-center py-1",
        className
      )}
      {...props}
    >
      <CaretDownIcon aria-hidden="true" className="size-4" />
    </SelectPrimitive.ScrollDownButton>
  )
}

export {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectLabel,
  SelectScrollDownButton,
  SelectScrollUpButton,
  SelectTrigger,
  SelectValue,
}
