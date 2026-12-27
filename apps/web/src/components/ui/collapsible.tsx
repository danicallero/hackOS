"use client"

import type * as React from "react"
import { CaretDownIcon } from "@phosphor-icons/react/dist/csr/CaretDown";
import { Collapsible as CollapsiblePrimitive } from "radix-ui"
import { Fold, useUnfolding } from "@/components/ui/fold"
import { cn } from "@/lib/utils"

function Collapsible({
  ...props
}: React.ComponentProps<typeof CollapsiblePrimitive.Root>) {
  return <CollapsiblePrimitive.Root data-slot="collapsible" {...props} />
}

/**
 * H72: draws the whole row, so the wash meets the ends of its hairline and the heading, `trailing`,
 * the chevron and the folded content share one inset.
 */
function CollapsibleTrigger({
  children,
  trailing,
  ...props
}: Omit<React.ComponentProps<typeof CollapsiblePrimitive.Trigger>, "asChild" | "className"> & {
  children: React.ReactNode
  /** Controls of the row, before the chevron: they keep their own click. */
  trailing?: React.ReactNode
}) {
  return (
    <div
      data-slot="collapsible-row"
      className="list-row flex min-h-10 min-w-0 items-center gap-2 text-muted-foreground [&:has(>[data-state=open])>svg]:rotate-180"
    >
      <CollapsiblePrimitive.Trigger
        data-slot="collapsible-trigger"
        className="row-target flex min-w-0 flex-1 items-center gap-3 py-2 text-left type-label"
        {...props}
      >
        {children}
      </CollapsiblePrimitive.Trigger>
      {trailing}
      <CaretDownIcon aria-hidden="true" className="pointer-events-none size-4 shrink-0 transition-transform duration-(--motion-base)" />
    </div>
  )
}

function CollapsibleContent({
  className,
  children,
  ...props
}: React.ComponentProps<typeof CollapsiblePrimitive.Content>) {
  const unfolding = useUnfolding()
  return (
    <CollapsiblePrimitive.Content data-slot="collapsible-content" {...props}>
      <Fold
        unfolding={unfolding}
        className={cn(
          "[[data-slot=collapsible-row]~*_&]:not-has-[>.list-row]:px-(--row-inset)",
          className,
        )}
      >
        {children}
      </Fold>
    </CollapsiblePrimitive.Content>
  )
}

export { Collapsible, CollapsibleTrigger, CollapsibleContent }
