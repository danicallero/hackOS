"use client"

import * as React from "react"

type FieldControlContextValue = {
  id: string
  describedBy: string[]
  invalid: boolean
  required: boolean
}

export const FieldControlContext = React.createContext<FieldControlContextValue | null>(null)

/** Explicit props win over the row's ids and invalid state. */
export function useFieldControlProps({
  id,
  "aria-describedby": describedBy,
  "aria-invalid": invalid,
  "aria-required": required,
}: {
  id?: string
  "aria-describedby"?: string
  "aria-invalid"?: React.AriaAttributes["aria-invalid"]
  "aria-required"?: React.AriaAttributes["aria-required"]
}) {
  const field = React.useContext(FieldControlContext)
  if (!field || !id || field.id !== id) {
    return { "aria-describedby": describedBy, "aria-invalid": invalid, "aria-required": required }
  }
  const tokens = [...(describedBy?.split(" ") ?? []), ...field.describedBy].filter(Boolean)
  return {
    "aria-describedby": tokens.length ? [...new Set(tokens)].join(" ") : undefined,
    "aria-invalid": invalid ?? (field.invalid || undefined),
    "aria-required": required ?? (field.required || undefined),
  }
}
