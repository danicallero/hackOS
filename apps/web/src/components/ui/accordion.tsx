"use client"

import * as React from "react"
import { CaretDownIcon } from "@phosphor-icons/react/dist/csr/CaretDown";
import { Accordion as AccordionPrimitive } from "radix-ui"

import { Fold, useUnfolding } from "@/components/ui/fold"
import { cn } from "@/lib/utils"

/** H72: opening a block never closes another, which would move the button just pressed. */
function Accordion(props: Omit<AccordionPrimitive.AccordionMultipleProps, "type">) {
  return <AccordionPrimitive.Root data-slot="accordion" {...props} type="multiple" />
}

function AccordionItem({
  className,
  ...props
}: React.ComponentProps<typeof AccordionPrimitive.Item>) {
  return (
    <AccordionPrimitive.Item
      data-slot="accordion-item"
      className={cn("border-b last:border-b-0", className)}
      {...props}
    />
  )
}

function AccordionTrigger({
  className,
  children,
  ...props
}: React.ComponentProps<typeof AccordionPrimitive.Trigger>) {
  return (
    <AccordionPrimitive.Header className="flex">
      <AccordionPrimitive.Trigger
        data-slot="accordion-trigger"
        className={cn(
          // The focus ring runs past the text instead of over it.
          "-mx-1 flex flex-1 items-start justify-between gap-4 rounded-control px-1 py-4 text-left type-label transition-[color,background-color] hover:underline focus-inset disabled:pointer-events-none disabled:opacity-50 [&[data-state=open]>svg]:rotate-180",
          className
        )}
        {...props}
      >
        {children}
        <CaretDownIcon aria-hidden="true" className="pointer-events-none size-4 shrink-0 translate-y-0.5 text-muted-foreground transition-transform duration-(--motion-base) ease-(--ease-move)" />
      </AccordionPrimitive.Trigger>
    </AccordionPrimitive.Header>
  )
}

function AccordionContent({
  className,
  children,
  ...props
}: React.ComponentProps<typeof AccordionPrimitive.Content>) {
  const unfolding = useUnfolding()
  return (
    <AccordionPrimitive.Content data-slot="accordion-content" className="text-sm" {...props}>
      <Fold unfolding={unfolding} className={cn("pt-0 pb-4", className)}>
        {children}
      </Fold>
    </AccordionPrimitive.Content>
  )
}

export { Accordion, AccordionItem, AccordionTrigger, AccordionContent }
