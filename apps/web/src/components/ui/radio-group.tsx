"use client";

import { CheckCircleIcon } from "@phosphor-icons/react/dist/csr/CheckCircle";
import { CircleIcon } from "@phosphor-icons/react/dist/csr/Circle";
import { createContext, useContext, useId } from "react";
import { cn } from "@/lib/utils";

type RadioValue = string | number;

interface RadioGroupState {
  name: string;
  value: RadioValue | null;
  onValueChange: (value: never) => void;
  disabled: boolean;
  card: boolean;
}

const RadioGroupContext = createContext<RadioGroupState | null>(null);

/**
 * One question with a single answer: native radios in a named fieldset, so arrow keys,
 * Tab stops and announcements come from the platform. `list` options sit as plain rows
 * (or inline); `card` options are bordered tiles for answers that carry a consequence.
 * Two to four short options that switch a view are a `SegmentedControl` instead.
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
  layout = "stack",
  className,
  children,
}: {
  label: React.ReactNode;
  /** Draws the legend; by default it only names the group for assistive technology. */
  showLabel?: boolean;
  labelClassName?: string;
  value: V | null;
  onValueChange: (value: V) => void;
  name?: string;
  disabled?: boolean;
  variant?: "list" | "card";
  layout?: "stack" | "inline" | "grid";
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
  };
  return (
    <RadioGroupContext.Provider value={state}>
      <fieldset
        data-slot="radio-group"
        disabled={disabled}
        className="m-0 min-w-0 space-y-2 border-0 p-0"
      >
        <legend
          className={showLabel ? cn("mb-2 text-sm font-medium leading-none", labelClassName) : "sr-only"}
        >
          {label}
        </legend>
        <div
          className={cn(
            layout === "stack" && "grid gap-2",
            layout === "grid" && "grid gap-2 sm:grid-cols-2",
            layout === "inline" && "flex flex-wrap items-center gap-x-4 gap-y-2",
            variant === "list" && layout === "stack" && "gap-0.5",
            className,
          )}
        >
          {children}
        </div>
      </fieldset>
    </RadioGroupContext.Provider>
  );
}

export function RadioOption<V extends RadioValue>({
  value,
  label,
  description,
  disabled = false,
}: {
  value: V;
  label: React.ReactNode;
  /** Only for a consequence the label does not make obvious. */
  description?: React.ReactNode;
  disabled?: boolean;
}) {
  const group = useContext(RadioGroupContext);
  if (!group) throw new Error("RadioOption belongs inside a RadioGroup");
  const checked = group.value === value;
  const Mark = checked ? CheckCircleIcon : CircleIcon;
  return (
    <label
      className={cn(
        "flex min-w-0 cursor-pointer items-start gap-3 text-sm has-disabled:cursor-not-allowed has-disabled:opacity-50",
        group.card
          ? cn(
              "rounded-control border p-3",
              checked ? "border-primary bg-primary/5" : "border-border hover:bg-muted/50",
            )
          : "py-1.5",
      )}
    >
      <input
        type="radio"
        name={group.name}
        value={String(value)}
        checked={checked}
        disabled={disabled || group.disabled}
        onChange={() => group.onValueChange(value as never)}
        className="peer sr-only"
      />
      <Mark
        aria-hidden="true"
        weight={checked ? "fill" : "regular"}
        className={cn(
          "size-5 shrink-0 rounded-full peer-focus-visible:ring-[3px] peer-focus-visible:ring-ring/50",
          checked ? "text-primary" : "text-muted-foreground",
        )}
      />
      <span className="min-w-0 flex-1">
        <span className={cn("block wrap-anywhere", description && "font-medium")}>{label}</span>
        {description && (
          <span className="block text-muted-foreground text-sm text-pretty">{description}</span>
        )}
      </span>
    </label>
  );
}
