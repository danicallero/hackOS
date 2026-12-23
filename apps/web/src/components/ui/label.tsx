"use client"

import * as React from "react"
import { Label as LabelPrimitive } from "radix-ui"

import { useLocale } from "@/lib/i18n"
import { cn } from "@/lib/utils"

/** The one mark of a compulsory field; the control carries `aria-required` itself. */
function RequiredMark() {
  const { t } = useLocale()
  return (
    // Out of the flow: some fields become compulsory while the form is open, and nothing may move.
    <span className="relative">
      <span
        aria-hidden="true"
        data-slot="required-mark"
        className="absolute left-0 ml-0.5 text-destructive"
      >
        *
      </span>
      <span className="sr-only"> ({t("required")})</span>
    </span>
  )
}

function Label({
  className,
  required = false,
  id,
  htmlFor,
  children,
  ...props
}: React.ComponentProps<typeof LabelPrimitive.Root> & { required?: boolean }) {
  return (
    <LabelPrimitive.Root
      data-slot="label"
      data-required={required || undefined}
      // A composite control names its other parts after its label.
      id={id ?? (htmlFor && `${htmlFor}-label`)}
      htmlFor={htmlFor}
      className={cn(
        "flex items-center gap-2 type-row-title select-none group-data-[disabled=true]:pointer-events-none group-data-[disabled=true]:opacity-50 peer-disabled:cursor-not-allowed peer-disabled:opacity-50",
        className
      )}
      {...props}
    >
      {required ? (
        <span>
          {children}
          <RequiredMark />
        </span>
      ) : (
        children
      )}
    </LabelPrimitive.Root>
  )
}

export { Label, RequiredMark }
