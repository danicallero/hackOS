"use client"

import * as React from "react"

import { cn } from "@/lib/utils"

import { useFieldControlProps } from "./field-context"
import { fieldControl } from "./field-styles"

type InputProps = Omit<React.ComponentProps<"input">, "size"> & {
  /** Matches the shared Button and SelectTrigger control scale. */
  size?: "default" | "lg"
}

function Input({ className, type, size = "default", ...props }: InputProps) {
  const fieldProps = useFieldControlProps(props)
  return (
    <input
      type={type}
      data-slot="input"
      data-size={size}
      className={cn(
        fieldControl,
        "w-full min-w-0 text-[var(--field-foreground)] px-3 py-1.5 text-base selection:bg-primary selection:text-primary-foreground file:inline-flex file:h-control-xs file:border-0 file:bg-transparent file:text-sm file:font-medium file:text-foreground placeholder:text-muted-foreground disabled:pointer-events-none read-only:bg-muted/50 md:text-sm",
        "data-[size=default]:h-control data-[size=lg]:h-control-lg",
        className
      )}
      {...props}
      {...fieldProps}
    />
  )
}

export { Input }
