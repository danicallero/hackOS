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
  name,
  bare = false,
  onChange,
}: {
  label: string;
  /** Under a column that names it, so from tablets up the label is only heard. */
  bare?: boolean;
  /** When several fields share the label, what each one is called. */
  name?: string;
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
      <div className={bare ? "space-y-2 md:space-y-0" : "space-y-2"}>
        <Label htmlFor={id} className={bare ? "md:sr-only" : undefined}>
          {label}
        </Label>
        <Input
          id={id}
          inputMode={step < 1 ? "decimal" : "numeric"}
          autoComplete="off"
          aria-label={name}
          className={bare ? "tabular-nums md:text-right" : undefined}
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
