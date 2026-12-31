"use client";

import type { Icon } from "@phosphor-icons/react";
import { RadioButtonIcon } from "@phosphor-icons/react/dist/csr/RadioButton";
import { CircleIcon } from "@phosphor-icons/react/dist/csr/Circle";
import { createContext, useContext, useId } from "react";
import { FieldError } from "@/components/ui/field-error";
import { chosenCard } from "@/components/ui/field-styles";
import { RequiredMark } from "@/components/ui/label";
import { HoverHint } from "@/components/ui/tooltip";
import { cn } from "@/lib/utils";

type RadioValue = string | number;

interface RadioGroupState {
  name: string;
  value: RadioValue | null;
  onValueChange: (value: never) => void;
  disabled: boolean;
  card: boolean;
  large: boolean;
  invalid: boolean;
}

const RadioGroupContext = createContext<RadioGroupState | null>(null);

/**
 * Native radios in a fieldset so arrow keys, Tab stops and announcements come from
 * the platform. `card` is for answers that carry a consequence; a short view switch
 * is a `SegmentedControl`.
 */
export function RadioGroup<V extends RadioValue>({
  label,
  showLabel = false,
  labelClassName,
  value,
  onValueChange,
  name,
  disabled = false,
  variant = "list",
  size = "default",
  layout = "stack",
  required = false,
  error,
  className,
  children,
}: {
  label: React.ReactNode;
  showLabel?: boolean;
  labelClassName?: string;
  value: V | null;
  onValueChange: (value: V) => void;
  name?: string;
  disabled?: boolean;
  variant?: "list" | "card";
  /** `lg` is for a card that is the whole question of a guided step. */
  size?: "default" | "lg";
  layout?: "stack" | "inline" | "grid";
  required?: boolean;
  /** Drawn under the options and read with the group. */
  error?: React.ReactNode;
  className?: string;
  children: React.ReactNode;
}) {
  const generated = useId();
  const state: RadioGroupState = {
    name: name ?? generated,
    value,
    onValueChange: onValueChange as (value: never) => void,
    disabled,
    card: variant === "card",
    large: variant === "card" && size === "lg",
    invalid: Boolean(error),
  };
  return (
    <RadioGroupContext.Provider value={state}>
      <fieldset
        data-slot="radio-group"
        role="radiogroup"
        aria-labelledby={`${generated}-legend`}
        aria-required={required || undefined}
        aria-invalid={error ? true : undefined}
        aria-describedby={error ? `${generated}-error` : undefined}
        disabled={disabled}
        className="min-w-0 space-y-2 border-0 p-0"
      >
        <legend
          id={`${generated}-legend`}
          className={showLabel ? cn("mb-2 type-row-title", labelClassName) : "sr-only"}
        >
          {label}
          {required && <RequiredMark />}
        </legend>
        <div
          className={cn(
            layout === "stack" && "grid gap-2",
            layout === "grid" && "grid gap-2 sm:grid-cols-2",
            layout === "inline" && "flex flex-wrap items-center gap-x-4 gap-y-2",
            variant === "list" && layout === "stack" && "gap-0.5",
            state.large && "gap-3",
            className,
          )}
        >
          {children}
        </div>
        {error && <FieldError id={`${generated}-error`}>{error}</FieldError>}
      </fieldset>
    </RadioGroupContext.Provider>
  );
}

export function RadioOption<V extends RadioValue>({
  value,
  label,
  description,
  icon,
  disabled = false,
}: {
  value: V;
  label: React.ReactNode;
  /** Only for a consequence the label does not make obvious. */
  description?: React.ReactNode;
  /** Takes the place of the radio mark and fills when chosen. */
  icon?: Icon;
  disabled?: boolean;
}) {
  const group = useContext(RadioGroupContext);
  if (!group) throw new Error("RadioOption belongs inside a RadioGroup");
  const id = useId();
  const checked = group.value === value;
  const Mark = icon ?? (checked ? RadioButtonIcon : CircleIcon);
  return (
    <label
      className={cn(
        "flex min-w-0 cursor-pointer has-disabled:cursor-not-allowed has-disabled:opacity-50",
        group.large
          ? cn(
              "items-center gap-4 rounded-surface border bg-card p-(--inset-surface) transition-colors focus-outline",
              checked
                ? chosenCard
                : "not-has-disabled:hover:border-primary/50 not-has-disabled:hover:bg-accent",
              group.invalid && "border-destructive",
            )
          : cn(
              "items-start gap-3 text-sm",
              group.card
                ? cn(
                    "rounded-control border p-(--inset-compact)",
                    checked ? chosenCard : "border-border hover:bg-row-hover",
                    group.invalid && "border-destructive",
                  )
                : "py-1.5",
            ),
      )}
    >
      <input
        type="radio"
        name={group.name}
        value={String(value)}
        checked={checked}
        disabled={disabled || group.disabled}
        aria-labelledby={`${id}-label`}
        aria-describedby={description ? `${id}-description` : undefined}
        onChange={() => group.onValueChange(value as never)}
        className="peer sr-only"
      />
      <Mark
        aria-hidden="true"
        weight={checked ? "fill" : icon ? "duotone" : "regular"}
        className={cn(
          "shrink-0",
          group.large
            ? "size-6"
            : "size-5 rounded-full peer-focus-visible:ring-[3px] peer-focus-visible:ring-ring/50",
          checked || icon
            ? "text-primary"
            : group.invalid
              ? "text-destructive"
              : "text-muted-foreground",
        )}
      />
      <span className="min-w-0 flex-1">
        <span
          id={`${id}-label`}
          className={cn("block wrap-anywhere", description && "font-medium")}
        >
          {label}
        </span>
        {description && (
          <span
            id={`${id}-description`}
            className="block type-meta text-pretty"
          >
            {description}
          </span>
        )}
      </span>
    </label>
  );
}

/** An answer that is seen instead of read, as a color; its name is announced and shown on hover. */
export function RadioSwatch<V extends RadioValue>({
  value,
  label,
  background,
}: {
  value: V;
  label: string;
  background: string;
}) {
  const group = useContext(RadioGroupContext);
  if (!group) throw new Error("RadioSwatch belongs inside a RadioGroup");
  return (
    <HoverHint text={label}>
      <label
        className="grid size-control cursor-pointer place-items-center rounded-full border border-input ring-offset-2 ring-offset-background focus-outline has-checked:ring-2 has-checked:ring-primary has-disabled:cursor-not-allowed has-disabled:opacity-50"
        style={{ background }}
      >
        <input
          type="radio"
          name={group.name}
          value={String(value)}
          checked={group.value === value}
          disabled={group.disabled}
          aria-label={label}
          onChange={() => group.onValueChange(value as never)}
          className="sr-only"
        />
      </label>
    </HoverHint>
  );
}
