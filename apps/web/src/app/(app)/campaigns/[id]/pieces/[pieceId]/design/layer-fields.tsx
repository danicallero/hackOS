"use client";

import { type BrandColors, brandShades } from "@hackos/shared/brand-colors";
import type { DesignBackground } from "@hackos/shared/campaign-design";
import { useId, useState } from "react";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { HoverHint } from "@/components/ui/tooltip";
import { type MessageKey, useLocale } from "@/lib/i18n";
import { cn } from "@/lib/utils";
import { BACKGROUND_NAMES } from "./layer-copy";

/** Enter, an arrow or leaving it changes the piece; what is not a number goes back. */
export function NumberField({
  label,
  value,
  min,
  max,
  disabled,
  onChange,
}: {
  label: string;
  value: number;
  min: number;
  max: number;
  disabled: boolean;
  onChange: (value: number) => void;
}) {
  const id = useId();
  const [typed, setTyped] = useState<string | null>(null);

  function commit(next: number) {
    setTyped(null);
    if (Number.isNaN(next)) return;
    const allowed = Math.min(max, Math.max(min, Math.round(next)));
    if (allowed !== value) onChange(allowed);
  }
  const read = () => (typed?.trim() ? Number(typed.replace(",", ".")) : Number.NaN);

  return (
    <div className="grid min-w-0 gap-2">
      <Label htmlFor={id}>{label}</Label>
      <Input
        id={id}
        inputMode="numeric"
        autoComplete="off"
        disabled={disabled}
        value={typed ?? String(value)}
        onChange={(event) => setTyped(event.target.value)}
        onBlur={() => typed !== null && commit(read())}
        onKeyDown={(event) => {
          if (event.key === "Enter") {
            event.preventDefault();
            commit(read());
          } else if (event.key === "Escape" && typed !== null) {
            event.stopPropagation();
            setTyped(null);
          } else if (event.key === "ArrowUp" || event.key === "ArrowDown") {
            event.preventDefault();
            const by = (event.shiftKey ? 10 : 1) * (event.key === "ArrowUp" ? 1 : -1);
            commit((typed === null ? value : read()) + by);
          }
        }}
      />
    </div>
  );
}

/** The options of a set, by the key of their name. */
export function ChoiceField<Value extends string>({
  label,
  value,
  options,
  disabled,
  onChange,
}: {
  label: string;
  value: Value;
  options: readonly (readonly [Value, MessageKey])[];
  disabled: boolean;
  onChange: (value: Value) => void;
}) {
  const { t } = useLocale();
  const id = useId();
  return (
    <div className="grid min-w-0 gap-2">
      <Label htmlFor={id}>{label}</Label>
      <Select value={value} disabled={disabled} onValueChange={(next) => onChange(next as Value)}>
        <SelectTrigger id={id} className="w-full">
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          {options.map(([option, name]) => (
            <SelectItem key={option} value={option}>
              {t(name)}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </div>
  );
}

function groundOf(color: DesignBackground, colors: BrandColors): string {
  const shades = brandShades(colors);
  switch (color) {
    case "dark":
      return shades.navy;
    case "light":
      return shades.paper;
    case "sky":
      return shades.skyPlain;
    case "accent":
      return shades.red;
    case "highlight":
      return shades.yellow;
    case "openSky":
      return `linear-gradient(${shades.skyPlain}, ${shades.skyTop})`;
    case "night":
      return `linear-gradient(${shades.navy}, ${shades.navyGlow})`;
  }
}

/** Native radios give the arrow keys and what is announced. */
export function ColorField<Color extends DesignBackground>({
  label,
  hidesLabel = false,
  value,
  options,
  colors,
  disabled,
  onChange,
}: {
  label: string;
  /** The heading above already says it. */
  hidesLabel?: boolean;
  value: Color;
  options: readonly Color[];
  /** The ones the edition has chosen. */
  colors: BrandColors;
  disabled: boolean;
  onChange: (value: Color) => void;
}) {
  const { t } = useLocale();
  const name = useId();
  return (
    <fieldset disabled={disabled} className="min-w-0 disabled:opacity-50">
      <legend className={cn("mb-2 type-label", hidesLabel && "sr-only")}>{label}</legend>
      <div className="flex flex-wrap gap-2">
        {options.map((option) => {
          const colorName = t(BACKGROUND_NAMES[option]);
          return (
            <HoverHint key={option} text={colorName}>
              <label
                aria-label={colorName}
                className="grid size-control cursor-pointer place-items-center rounded-full border border-input has-[:checked]:ring-2 has-[:checked]:ring-primary has-[:checked]:ring-offset-2 has-[:checked]:ring-offset-background has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-4 has-[:focus-visible]:outline-ring"
                style={{ background: groundOf(option, colors) }}
              >
                <input
                  type="radio"
                  name={name}
                  aria-label={colorName}
                  checked={option === value}
                  onChange={() => onChange(option)}
                  className="sr-only"
                />
              </label>
            </HoverHint>
          );
        })}
      </div>
    </fieldset>
  );
}
