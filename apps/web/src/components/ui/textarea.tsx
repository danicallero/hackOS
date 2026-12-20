"use client"

import * as React from "react"

import { cn } from "@/lib/utils"

import { useFieldControlProps } from "./field-context"
import { fieldControl } from "./field-styles"

function Textarea({ className, ...props }: React.ComponentProps<"textarea">) {
  const fieldProps = useFieldControlProps(props)
  return (
    <textarea
      data-slot="textarea"
      className={cn(
        fieldControl,
        "flex field-sizing-content min-h-[var(--control-height-textarea)] w-full text-[var(--field-foreground)] px-3 py-2 text-base placeholder:text-muted-foreground read-only:bg-muted/50 md:text-sm",
        className
      )}
      {...props}
      {...fieldProps}
    />
  )
}

export { Textarea }
