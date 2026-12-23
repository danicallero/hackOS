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
import { listField, selectChevron } from "./field-styles"

/** Reads as text in a row until it is pointed at, focused or open; its value keeps the row's edge. */
const bareTrigger =
  "-mx-1.5 border-0 bg-transparent px-1.5 shadow-none hover:not-disabled:bg-row-hover data-[state=open]:bg-row-hover"
/** Puts the options' text under the value: a framed field does it on its own. */
const BARE_ALIGN_OFFSET = -7

const BareContext = React.createContext(false)

function Select({
  bare = false,
  ...props
}: React.ComponentProps<typeof SelectPrimitive.Root> & {
  /** No frame: for a value inside a row that already has its own. */
  bare?: boolean
}) {
  const overlay = useOverlayPortalState()

  return (
    <OverlayPortalContext.Provider value={overlay}>
      <BareContext.Provider value={bare}>
        <SelectPrimitive.Root data-slot="select" {...props} />
      </BareContext.Provider>
    </OverlayPortalContext.Provider>
  )
}

function SelectGroup({
  ...props
}: React.ComponentProps<typeof SelectPrimitive.Group>) {
  return <SelectPrimitive.Group data-slot="select-group" {...props} />
}

/** Radix drops `className` and `style` here, so the type refuses them: style the children. */
function SelectValue({
  ...props
}: Omit<React.ComponentProps<typeof SelectPrimitive.Value>, "className" | "style">) {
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
  const bare = React.useContext(BareContext)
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
        listField,
        "w-fit whitespace-nowrap data-placeholder:text-muted-foreground data-[size=default]:h-control data-[size=lg]:h-control-lg data-[size=content]:h-auto data-[size=content]:min-h-control data-[size=content]:whitespace-normal data-[size=content]:py-2 *:data-[slot=select-value]:min-w-0 *:data-[slot=select-value]:flex-1 *:data-[slot=select-value]:truncate *:data-[slot=select-value]:whitespace-nowrap *:data-[slot=select-value]:has-[>*]:flex *:data-[slot=select-value]:items-center *:data-[slot=select-value]:gap-2 data-[size=content]:*:data-[slot=select-value]:whitespace-normal data-[size=content]:*:data-[slot=select-value]:text-pretty [&_svg]:pointer-events-none [&_svg]:shrink-0 [&_svg:not([class*='size-'])]:size-4 [&_svg:not([class*='text-'])]:text-muted-foreground",
        bare && bareTrigger,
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
  alignOffset,
  sideOffset = 4,
  attached = false,
  ...props
}: Omit<React.ComponentProps<typeof SelectPrimitive.Content>, "position"> & {
  /** Joins the list to a frameless trigger; the trigger adds `attachedTrigger`. */
  attached?: boolean
}) {
  const { container } = useOverlayPortalContext() ?? {}
  const bare = React.useContext(BareContext)
  return (
    <SelectPrimitive.Portal container={container ?? undefined}>
      <SelectPrimitive.Content
        data-slot="select-content"
        className={cn(
          floatingLayer,
          "relative max-h-(--radix-select-content-available-height) max-w-[min(var(--radix-select-content-available-width),max(var(--radix-select-trigger-width),16rem))] min-w-(--radix-select-trigger-width) overflow-x-hidden overflow-y-auto",
          attached && [
            attachedList,
            "w-(--radix-select-trigger-width) overflow-visible! [--attached-head:var(--radix-select-trigger-height)]",
          ],
          className
        )}
        position="popper"
        align={align}
        alignOffset={alignOffset ?? (bare && align === "start" ? BARE_ALIGN_OFFSET : 0)}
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
        className="absolute right-2 flex size-4 items-center justify-center"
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
        "flex items-center justify-center py-1",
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
        "flex items-center justify-center py-1",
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
