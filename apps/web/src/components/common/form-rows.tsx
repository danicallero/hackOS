"use client";

// The mobile creator's grouped rows (H48, H59): one bounded card per concern, a
// leading symbol per row and hairlines that start where the text does.

import type { Icon as PhosphorIcon } from "@phosphor-icons/react";
import { CaretRightIcon } from "@phosphor-icons/react/dist/csr/CaretRight";
import { CheckCircleIcon } from "@phosphor-icons/react/dist/csr/CheckCircle";
import { CheckSquareIcon } from "@phosphor-icons/react/dist/csr/CheckSquare";
import { CircleIcon } from "@phosphor-icons/react/dist/csr/Circle";
import { SquareIcon } from "@phosphor-icons/react/dist/csr/Square";
import { createContext, useContext, useMemo } from "react";
import { PlainButton } from "@/components/common/plain-button";
import { FieldControlContext } from "@/components/ui/field-context";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { cn } from "@/lib/utils";

/** A field written straight on its row. */
export const BARE_FIELD =
  "border-0 bg-transparent px-0 shadow-none hover:border-0 focus-visible:border-0 focus-visible:ring-0 dark:bg-transparent";

type Variant = "grouped" | "settings";
const VariantContext = createContext<Variant>("grouped");

/**
 * Settings pages (docs/ui-standard.md §1 T4) draw the same rows open, with
 * each label above its field; elsewhere rows are grouped in a card.
 */
export function FormRowsVariant({
  value,
  children,
}: {
  value: Variant;
  children: React.ReactNode;
}) {
  return <VariantContext.Provider value={value}>{children}</VariantContext.Provider>;
}

export function RowGroup({ title, children }: { title?: string; children: React.ReactNode }) {
  const variant = useContext(VariantContext);
  if (variant === "settings")
    return (
      <div className="min-w-0 space-y-1">
        {title && <h4 className="pt-2 text-sm font-semibold text-muted-foreground">{title}</h4>}
        <div className="min-w-0">{children}</div>
      </div>
    );
  return (
    <section className="space-y-2">
      {title && <h3 className="px-4 text-sm font-semibold text-muted-foreground">{title}</h3>}
      <div className="overflow-hidden rounded-surface border bg-card">{children}</div>
    </section>
  );
}

export function Row({
  icon: Icon,
  marker,
  error,
  errorId,
  className,
  children,
}: {
  icon?: PhosphorIcon;
  /** Replaces the symbol in the leading column. */
  marker?: React.ReactNode;
  error?: string;
  errorId?: string;
  className?: string;
  children: React.ReactNode;
}) {
  const open = useContext(VariantContext) === "settings";
  return (
    <div className={cn("group/row flex items-stretch gap-3", !open && "pl-4")}>
      {marker ??
        (Icon && (
          <span className="flex h-13 w-5 shrink-0 items-center justify-center">
            <Icon aria-hidden="true" className="size-5 text-muted-foreground" />
          </span>
        ))}
      <div className={cn("min-w-0 flex-1 border-b group-last/row:border-b-0", !open && "pr-4")}>
        <div className={cn("flex items-center gap-3", open ? "min-h-10" : "min-h-12", className)}>
          {children}
        </div>
        {error && <FieldError id={errorId}>{error}</FieldError>}
      </div>
    </div>
  );
}

/** A labelled control: beside its label, or under it where there is no room. */
export function FieldRow({
  id,
  label,
  hint,
  error,
  children,
}: {
  /** The control's id; hint and error are `${id}-hint` and `${id}-error`. */
  id: string;
  label: string;
  /** Only for a consequence that the label does not make obvious. */
  hint?: string;
  error?: string;
  children: React.ReactNode;
}) {
  const settings = useContext(VariantContext) === "settings";
  const field = useMemo(
    () => ({
      id,
      describedBy: [hint && `${id}-hint`, error && `${id}-error`].filter((token): token is string =>
        Boolean(token),
      ),
      invalid: Boolean(error),
    }),
    [id, hint, error],
  );
  return (
    <FieldControlContext.Provider value={field}>
      {settings ? (
        <div className="min-w-0 space-y-(--space-related) py-2">
          <Label htmlFor={id}>{label}</Label>
          <div className="flex min-w-0 items-center gap-2 *:min-w-0">{children}</div>
          {hint && (
            <p id={`${id}-hint`} className="text-muted-foreground text-sm text-pretty">
              {hint}
            </p>
          )}
          {error && <FieldError id={`${id}-error`}>{error}</FieldError>}
        </div>
      ) : (
        <Row
          error={error}
          errorId={`${id}-error`}
          className="flex-col items-stretch gap-(--space-related) py-2 sm:flex-row sm:items-center sm:justify-between sm:gap-4"
        >
          <span className="min-w-0">
            <Label htmlFor={id} className="font-normal">
              {label}
            </Label>
            {hint && (
              <span id={`${id}-hint`} className="block text-muted-foreground text-xs text-pretty">
                {hint}
              </span>
            )}
          </span>
          <div className="flex shrink-0 items-center gap-2 *:min-w-0 sm:w-72 sm:justify-end">
            {children}
          </div>
        </Row>
      )}
    </FieldControlContext.Provider>
  );
}

/** A row that says what a concern holds and opens its subview. */
export function SummaryRow({
  id,
  icon,
  label,
  value,
  muted = false,
  error,
  onOpen,
}: {
  id: string;
  icon: PhosphorIcon;
  label: string;
  value?: string;
  /** The label reads as a placeholder until the row has something to show. */
  muted?: boolean;
  error?: string;
  onOpen: () => void;
}) {
  return (
    <Row icon={icon} error={error} errorId={`${id}-error`}>
      <PlainButton
        type="button"
        id={id}
        onClick={onOpen}
        aria-describedby={error ? `${id}-error` : undefined}
        className="flex min-h-12 w-full min-w-0 items-center gap-3 rounded-control text-left outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50 focus-visible:ring-inset"
      >
        <span className={cn("shrink-0 text-sm", muted && "text-muted-foreground")}>{label}</span>
        <span className="min-w-0 flex-1 truncate text-right text-sm text-muted-foreground">
          {value}
        </span>
        <CaretRightIcon aria-hidden="true" className="size-3.5 shrink-0 text-muted-foreground" />
      </PlainButton>
    </Row>
  );
}

export function SwitchRow({
  id,
  icon,
  label,
  checked,
  disabled,
  onCheckedChange,
}: {
  id: string;
  icon?: PhosphorIcon;
  label: string;
  checked: boolean;
  disabled?: boolean;
  onCheckedChange: (checked: boolean) => void;
}) {
  return (
    <Row icon={icon} className="justify-between">
      <Label htmlFor={id} className="min-w-0 py-2 font-normal">
        {label}
      </Label>
      <Switch id={id} checked={checked} disabled={disabled} onCheckedChange={onCheckedChange} />
    </Row>
  );
}

/** A selectable row: a native radio or checkbox drawn as the app's round check. */
export function ChoiceRow({
  label,
  hint,
  className,
  ...input
}: { label: string; hint?: string } & Omit<React.ComponentProps<"input">, "className"> & {
    className?: string;
  }) {
  // Round marks pick one, square marks pick any: the shape says which before trying.
  const [Checked, Unchecked] =
    input.type === "checkbox" ? [CheckSquareIcon, SquareIcon] : [CheckCircleIcon, CircleIcon];
  const Mark = input.checked ? Checked : Unchecked;
  return (
    <div className={cn("group/row relative pl-4", className)}>
      <label className="flex cursor-pointer items-stretch gap-3 has-disabled:cursor-not-allowed has-disabled:opacity-50">
        <input {...input} className="peer sr-only" />
        <span className="flex min-h-12 w-6 shrink-0 items-center justify-center rounded-full peer-focus-visible:ring-[3px] peer-focus-visible:ring-ring/50">
          <Mark
            aria-hidden="true"
            weight={input.checked ? "fill" : "regular"}
            className={cn("size-6", input.checked ? "text-primary" : "text-muted-foreground")}
          />
        </span>
        <span className="flex min-w-0 flex-1 flex-col justify-center border-b py-2 pr-4 text-sm group-last/row:border-b-0">
          {label}
          {hint && <span className="text-muted-foreground text-xs">{hint}</span>}
        </span>
      </label>
    </div>
  );
}

export function FieldError({
  id,
  className,
  children,
  slot,
}: {
  id?: string;
  className?: string;
  children: React.ReactNode;
  slot?: string;
}) {
  return (
    <p
      id={id}
      data-slot={slot}
      role="alert"
      className={cn("pb-2 text-sm text-destructive", className)}
    >
      {children}
    </p>
  );
}
