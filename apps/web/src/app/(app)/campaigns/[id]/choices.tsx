"use client";

import { useId } from "react";
import { Checkbox } from "@/components/ui/checkbox";

export function Choices<Option extends string>({
  legend,
  options,
  chosen,
  disabled,
  label,
  detail,
  onChange,
}: {
  legend: string;
  options: readonly Option[];
  chosen: readonly Option[];
  disabled: boolean;
  label: (option: Option) => string;
  detail?: (option: Option) => string;
  onChange: (chosen: Option[]) => void;
}) {
  const id = useId();
  return (
    <fieldset disabled={disabled}>
      <legend className="type-label mb-1">{legend}</legend>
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
    </fieldset>
  );
}
