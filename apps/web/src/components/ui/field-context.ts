"use client"

import * as React from "react"

type FieldControlContextValue = {
  id: string
  describedBy: string[]
  invalid: boolean
}

/** Published by a labelled row so its control is wired to the row's hint and error. */
export const FieldControlContext = React.createContext<FieldControlContextValue | null>(null)

/** Explicit props win; the row only adds the ids and invalid state they leave out. */
export function useFieldControlProps({
  id,
  "aria-describedby": describedBy,
  "aria-invalid": invalid,
}: {
  id?: string
  "aria-describedby"?: string
  "aria-invalid"?: React.AriaAttributes["aria-invalid"]
}) {
  const field = React.useContext(FieldControlContext)
  if (!field || !id || field.id !== id) {
    return { "aria-describedby": describedBy, "aria-invalid": invalid }
  }
  const tokens = [...(describedBy?.split(" ") ?? []), ...field.describedBy].filter(Boolean)
  return {
    "aria-describedby": tokens.length ? [...new Set(tokens)].join(" ") : undefined,
    "aria-invalid": invalid ?? (field.invalid || undefined),
  }
}
