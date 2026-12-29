"use client";

import { useId } from "react";
import { Checkbox } from "@/components/ui/checkbox";
import { FieldError } from "@/components/ui/field-error";
import { RequiredMark } from "@/components/ui/label";

export function Choices<Option extends string>({
  id: ownId,
  legend,
  options,
  chosen,
  disabled,
  label,
  detail,
  required = false,
  error,
  onChange,
}: {
  /** Where the page takes the person when there is a problem. */
  id?: string;
  legend: string;
  options: readonly Option[];
  chosen: readonly Option[];
  disabled: boolean;
  label: (option: Option) => React.ReactNode;
  detail?: (option: Option) => string;
  required?: boolean;
  error?: string;
  onChange: (chosen: Option[]) => void;
}) {
  const id = useId();
  return (
    <fieldset
      id={ownId}
      tabIndex={ownId ? -1 : undefined}
      disabled={disabled}
      aria-describedby={error ? `${id}-error` : undefined}
      className="min-w-0"
    >
      <legend className="type-label mb-1">
        {legend}
        {required && <RequiredMark />}
      </legend>
      {options.map((option) => (
        <label
          key={option}
          htmlFor={`${id}-${option}`}
          className="flex min-h-control items-center gap-2 rounded-control px-2 text-sm hover:bg-row-hover"
        >
          <Checkbox
            id={`${id}-${option}`}
            checked={chosen.includes(option)}
            onCheckedChange={(checked) =>
              // In the order they are declared, whatever the order they were chosen in.
              onChange(
                options.filter((other) =>
                  other === option ? checked === true : chosen.includes(other),
                ),
              )
            }
          />
          <span className="min-w-0 flex-1">{label(option)}</span>
          {detail && <span className="tabular-nums type-meta">{detail(option)}</span>}
        </label>
      ))}
      {error && <FieldError id={`${id}-error`}>{error}</FieldError>}
    </fieldset>
  );
}
