"use client"

import * as React from "react"
import { cva, type VariantProps } from "class-variance-authority"
import { Slot } from "radix-ui"

import { Spinner } from "@/components/ui/spinner"
import { CompactLabels, HoverHint } from "@/components/ui/tooltip"
import { cn } from "@/lib/utils"

const buttonVariants = cva(
  "button inline-flex shrink-0 items-center justify-center gap-2 rounded-button border text-sm font-semibold whitespace-nowrap aria-invalid:border-destructive [&_svg]:pointer-events-none [&_svg]:shrink-0 [&_svg:not([class*='size-'])]:size-4",
  {
    variants: {
      variant: {
        default: "button-primary",
        warning: "button-warning",
        destructive: "button-destructive",
        outline: "button-outline",
        ghost: "button-ghost",
        link: "button-link border-0",
      },
      size: {
        default: "h-control px-5 py-2 has-[>svg:first-child]:pl-4",
        xs: "h-control-xs gap-1 px-3 text-xs has-[>svg:first-child]:pl-2.5 [&_svg:not([class*='size-'])]:size-3",
        lg: "h-control-lg px-7 has-[>svg:first-child]:pl-6",
        icon: "size-control",
        "icon-xs": "size-control-xs [&_svg:not([class*='size-'])]:size-3",
      },
      flush: { start: "", end: "" },
      /** Only its icon shows on phones: the label takes `max-sm:sr-only`. */
      iconOnly: {
        phone: "max-sm:w-control max-sm:px-0 max-sm:has-[>svg:first-child]:pl-0",
      },
    },
    compoundVariants: [
      // The label or glyph meets the edge: the margin gives back the padding and the border. On phones
      // both fit the page's margin, or the page would scroll sideways.
      { flush: "start", size: "default", class: "-ms-[calc(--spacing(5)+1px)] has-[>svg:first-child]:-ms-[calc(--spacing(4)+1px)] max-sm:ps-3 max-sm:has-[>svg:first-child]:pl-3 max-sm:-ms-[calc(--spacing(3)+1px)] max-sm:has-[>svg:first-child]:-ms-[calc(--spacing(3)+1px)]" },
      { flush: "start", size: "xs", class: "-ms-[calc(--spacing(3)+1px)] has-[>svg:first-child]:-ms-[calc(--spacing(2.5)+1px)]" },
      { flush: "start", size: "icon", class: "-ms-[calc((var(--control-height-default)-1rem)/2)]" },
      { flush: "start", size: "icon-xs", class: "-ms-[calc((var(--control-height-inline)-0.75rem)/2)]" },
      { flush: "end", size: "default", class: "-me-[calc(--spacing(5)+1px)] max-sm:pe-3 max-sm:-me-[calc(--spacing(3)+1px)]" },
      { flush: "end", size: "xs", class: "-me-[calc(--spacing(3)+1px)]" },
      { flush: "end", size: "icon", class: "-me-[calc((var(--control-height-default)-1rem)/2)]" },
      { flush: "end", size: "icon-xs", class: "-me-[calc((var(--control-height-inline)-0.75rem)/2)]" },
      // A link is text: no horizontal padding to cancel per call site.
      { variant: "link", size: ["default", "xs", "lg"], class: "px-0 has-[>svg:first-child]:pl-0" },
    ],
    defaultVariants: {
      variant: "default",
      size: "default",
    },
  }
)

const labelWhenHidden = (node: HTMLElement) =>
  node.hasAttribute("data-icon-only") ? node.textContent : undefined

function Button({
  className,
  variant = "default",
  size = "default",
  flush,
  iconOnly,
  asChild = false,
  title,
  loading = false,
  disabled,
  children,
  onClickCapture,
  onAuxClickCapture,
  onKeyDownCapture,
  onPointerDownCapture,
  ...props
}: React.ComponentProps<"button"> &
  VariantProps<typeof buttonVariants> & {
    asChild?: boolean
    loading?: boolean
  }) {
  const Comp = asChild ? Slot.Root : "button"
  const compacts = React.use(CompactLabels)
  const iconAlone = size === "icon" || size === "icon-xs"
  const explained = props["data-tooltip-trigger" as keyof typeof props] !== undefined
  const hint = explained ? undefined : (title ?? (iconAlone ? props["aria-label"] : undefined))

  const unavailable = Boolean(disabled || loading || props["aria-disabled"] === true || props["aria-disabled"] === "true")
  const content = (contentChildren: React.ReactNode) => (
    <>
      {loading && <Spinner data-slot="button-spinner" />}
      {contentChildren}
    </>
  )
  const renderedChildren = asChild && React.isValidElement<{ children?: React.ReactNode }>(children)
    ? React.cloneElement(children, undefined, loading ? content(children.props.children) : children.props.children)
    : loading ? content(children) : children

  const button = (
    <Comp
      data-slot="button"
      data-variant={variant}
      data-size={size}
      data-loading={loading || undefined}
      className={cn(buttonVariants({ variant, size, flush, iconOnly, className }))}
      {...props}
      // A native `disabled` drops the focus of the button that was just pressed.
      disabled={asChild || loading ? undefined : disabled}
      aria-disabled={(asChild && unavailable) || loading ? true : props["aria-disabled"]}
      aria-busy={loading || props["aria-busy"]}
      // Menus open on the press, before there is any click to block.
      onPointerDownCapture={(event) => {
        if (unavailable) {
          event.preventDefault()
          event.stopPropagation()
          return
        }
        onPointerDownCapture?.(event)
      }}
      onClickCapture={(event) => {
        if (unavailable) {
          event.preventDefault()
          event.stopPropagation()
          return
        }
        onClickCapture?.(event)
      }}
      onAuxClickCapture={(event) => {
        if (unavailable) {
          event.preventDefault()
          event.stopPropagation()
          return
        }
        onAuxClickCapture?.(event)
      }}
      onKeyDownCapture={(event) => {
        const opensMenu = event.key === "ArrowDown" && props["aria-haspopup"] !== undefined
        if (unavailable && (event.key === "Enter" || event.key === " " || opensMenu)) {
          event.preventDefault()
          event.stopPropagation()
          return
        }
        onKeyDownCapture?.(event)
      }}
    >
      {renderedChildren}
    </Comp>
  )
  if (hint) return <HoverHint text={hint}>{button}</HoverHint>
  return compacts && !explained ? <HoverHint text={labelWhenHidden}>{button}</HoverHint> : button
}

export { Button, buttonVariants }
