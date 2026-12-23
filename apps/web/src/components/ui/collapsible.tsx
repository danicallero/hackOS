"use client"

import type * as React from "react"
import { CaretDownIcon } from "@phosphor-icons/react/dist/csr/CaretDown";
import { Collapsible as CollapsiblePrimitive } from "radix-ui"

function Collapsible({
  ...props
}: React.ComponentProps<typeof CollapsiblePrimitive.Root>) {
  return <CollapsiblePrimitive.Root data-slot="collapsible" {...props} />
}

/**
 * H72: draws the heading itself, so its text and chevron always meet the edges of what it folds.
 * The hover wash runs past them instead of pushing them in.
 */
function CollapsibleTrigger({
  children,
  ...props
}: Omit<React.ComponentProps<typeof CollapsiblePrimitive.Trigger>, "asChild" | "className"> & {
  children: React.ReactNode
}) {
  return (
    <CollapsiblePrimitive.Trigger
      data-slot="collapsible-trigger"
      className="button-interaction -mx-1 flex min-h-10 w-[calc(100%+0.5rem)] min-w-0 items-center justify-between gap-2 rounded-control px-1 text-left type-label text-muted-foreground [&[data-state=open]>svg]:rotate-180"
      {...props}
    >
      {children}
      <CaretDownIcon aria-hidden="true" className="pointer-events-none size-4 shrink-0 transition-transform" />
    </CollapsiblePrimitive.Trigger>
  )
}

function CollapsibleContent({
  ...props
}: React.ComponentProps<typeof CollapsiblePrimitive.Content>) {
  return (
    <CollapsiblePrimitive.Content data-slot="collapsible-content" {...props} />
  )
}

export { Collapsible, CollapsibleTrigger, CollapsibleContent }
