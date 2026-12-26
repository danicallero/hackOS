"use client";

import { useEffect, useId, useState } from "react";
import { Hint } from "@/components/ui/hint";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

/** Each valid number changes the plan at once; anything else waits, and goes back on leaving. */
export function PlanNumber({
  label,
  hint,
  value,
  min = 0,
  max,
  step = 1,
  disabled,
  className,
  bare = false,
  onChange,
}: {
  label: string;
  /** In a row that already says what it is: compact, and its label is only heard. */
  bare?: boolean;
  hint?: string;
  value: number;
  min?: number;
  max: number;
  /** 0.5 also takes half minutes. */
  step?: number;
  disabled?: boolean;
  className?: string;
  onChange: (value: number) => void;
}) {
  const id = useId();
  const shown = String(Math.round(value * 10) / 10);
  const [text, setText] = useState(shown);
  useEffect(() => {
    setText((typed) => (Number(typed.replace(",", ".")) === Number(shown) ? typed : shown));
  }, [shown]);
  const read = (typed: string) => {
    const number = Number(typed.trim().replace(",", "."));
    const valid =
      typed.trim() !== "" && number >= min && number <= max && Number.isInteger(number / step);
    return valid ? number : null;
  };
  return (
    <div className={className}>
      <div className={bare ? undefined : "space-y-2"}>
        <Label htmlFor={id} className={bare ? "sr-only" : undefined}>
          {label}
        </Label>
        <Input
          id={id}
          inputMode={step < 1 ? "decimal" : "numeric"}
          autoComplete="off"
          className={
            // Its digits end where they do without the field.
            bare
              ? "ml-auto w-16 px-2 text-right tabular-nums data-[size=default]:h-control-xs md:-mr-[calc(--spacing(2)+1px)]"
              : undefined
          }
          value={text}
          disabled={disabled}
          aria-invalid={read(text) === null || undefined}
          aria-describedby={hint ? `${id}-hint` : undefined}
          onChange={(event) => {
            setText(event.target.value);
            const number = read(event.target.value);
            if (number !== null && number !== Number(shown)) onChange(number);
          }}
          onBlur={() => setText(shown)}
        />
        {hint && <Hint id={`${id}-hint`}>{hint}</Hint>}
      </div>
    </div>
  );
}
