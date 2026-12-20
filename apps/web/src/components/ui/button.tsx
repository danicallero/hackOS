"use client"

import * as React from "react"
import { cva, type VariantProps } from "class-variance-authority"
import { Slot } from "radix-ui"

import { SpinnerGapIcon } from "@phosphor-icons/react/dist/csr/SpinnerGap"

import { cn } from "@/lib/utils"

const buttonVariants = cva(
  "button inline-flex shrink-0 items-center justify-center gap-2 rounded-button border text-sm font-semibold whitespace-nowrap aria-invalid:border-destructive [&_svg]:pointer-events-none [&_svg]:shrink-0 [&_svg:not([class*='size-'])]:size-4",
  {
    variants: {
      variant: {
        default: "button-primary",
        destructive: "button-destructive",
        outline: "button-outline",
        secondary: "button-secondary",
        ghost: "button-ghost",
        link: "button-link",
      },
      size: {
        default: "h-control px-5 py-2 has-[>svg:first-child]:pl-4",
        xs: "h-control-xs gap-1 px-3 text-xs has-[>svg:first-child]:pl-2.5 [&_svg:not([class*='size-'])]:size-3",
        lg: "h-control-lg px-7 has-[>svg:first-child]:pl-6",
        icon: "size-control",
        "icon-xs": "size-control-xs [&_svg:not([class*='size-'])]:size-3",
      },
    },
    compoundVariants: [
      // A link is text: it has no horizontal padding of its own to cancel per call site.
      { variant: "link", size: ["default", "xs", "lg"], class: "px-0 has-[>svg:first-child]:pl-0" },
    ],
    defaultVariants: {
      variant: "default",
      size: "default",
    },
  }
)

function Button({
  className,
  variant = "default",
  size = "default",
  asChild = false,
  title,
  loading = false,
  disabled,
  children,
  onClickCapture,
  onAuxClickCapture,
  onKeyDownCapture,
  ...props
}: React.ComponentProps<"button"> &
  VariantProps<typeof buttonVariants> & {
    asChild?: boolean
    /** Keeps the action label visible and prevents activation while work is pending. */
    loading?: boolean
  }) {
  const Comp = asChild ? Slot.Root : "button"
  const labelTitle = typeof props["aria-label"] === "string" ? props["aria-label"] : undefined

  const unavailable = Boolean(disabled || loading || props["aria-disabled"] === true || props["aria-disabled"] === "true")
  const content = (contentChildren: React.ReactNode) => (
    <>
      {loading && <SpinnerGapIcon data-slot="button-spinner" className="size-4 motion-safe:animate-spin" aria-hidden="true" />}
      {contentChildren}
    </>
  )
  const renderedChildren = asChild && React.isValidElement<{ children?: React.ReactNode }>(children)
    ? React.cloneElement(children, undefined, loading ? content(children.props.children) : children.props.children)
    : loading ? content(children) : children

  return (
    <Comp
      data-slot="button"
      data-variant={variant}
      data-size={size}
      data-loading={loading || undefined}
      title={title ?? labelTitle}
      className={cn(buttonVariants({ variant, size, className }))}
      {...props}
      disabled={asChild ? undefined : disabled || loading}
      aria-disabled={asChild && unavailable ? true : props["aria-disabled"]}
      aria-busy={loading || props["aria-busy"]}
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
        if (unavailable && (event.key === "Enter" || event.key === " ")) {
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
}

export { Button, buttonVariants }
