"use client";

// H48, H59

import type { Icon as PhosphorIcon } from "@phosphor-icons/react";
import { CaretRightIcon } from "@phosphor-icons/react/dist/csr/CaretRight";
import { CheckCircleIcon } from "@phosphor-icons/react/dist/csr/CheckCircle";
import { CheckSquareIcon } from "@phosphor-icons/react/dist/csr/CheckSquare";
import { CircleIcon } from "@phosphor-icons/react/dist/csr/Circle";
import { SquareIcon } from "@phosphor-icons/react/dist/csr/Square";
import { createContext, useContext, useId, useMemo } from "react";
import { PlainButton } from "@/components/common/plain-button";
import { Checkbox } from "@/components/ui/checkbox";
import { FieldControlContext } from "@/components/ui/field-context";
import { FieldError } from "@/components/ui/field-error";
import { Hint } from "@/components/ui/hint";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { cn } from "@/lib/utils";

export const BARE_FIELD =
  "border-0 bg-transparent px-0 shadow-none hover:border-0 focus-visible:border-0 focus-visible:ring-0 dark:bg-transparent";

type Variant = "grouped" | "settings";
const VariantContext = createContext<Variant>("grouped");

/** docs/design/ui-standard.md §1 T4: settings pages draw the rows open. */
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
        {title && <h4 className="pt-2 type-subheading text-muted-foreground">{title}</h4>}
        <div className="min-w-0">{children}</div>
      </div>
    );
  return (
    <section className="space-y-2">
      {title && <h3 className="px-4 type-subheading text-muted-foreground">{title}</h3>}
      <div className="overflow-hidden rounded-surface border bg-card">{children}</div>
    </section>
  );
}

export function Row({
  icon: Icon,
  marker,
  className,
  children,
}: {
  icon?: PhosphorIcon;
  marker?: React.ReactNode;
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
        <div
          className={cn(
            "flex items-center gap-3",
            Icon ? "min-h-13" : open ? "min-h-10" : "min-h-12",
            className,
          )}
        >
          {children}
        </div>
      </div>
    </div>
  );
}

/**
 * An error takes the hint's place beside the control, so the row keeps its height. Hint and error
 * ids are `${id}-hint` and `${id}-error`.
 */
export function RowLabel({
  id,
  label,
  hint,
  error,
  required,
}: {
  id: string;
  label: string;
  hint?: string;
  error?: string;
  required?: boolean;
}) {
  return (
    <div className="flex min-w-0 flex-wrap items-baseline justify-between gap-x-3 sm:block">
      <Label htmlFor={id} required={required} className="font-normal">
        {label}
      </Label>
      {hint && (
        <span
          id={`${id}-hint`}
          className={cn("block type-meta text-pretty max-sm:basis-full", error && "sr-only")}
        >
          {hint}
        </span>
      )}
      {error && <FieldError id={`${id}-error`}>{error}</FieldError>}
    </div>
  );
}

export function FieldRow({
  id,
  label,
  hint,
  error,
  required = false,
  children,
}: {
  /** Hint and error ids are `${id}-hint` and `${id}-error`. */
  id: string;
  label: string;
  /** Only for a consequence the label does not make obvious. */
  hint?: string;
  error?: string;
  /** Marks the label and gives the control its `aria-required`. */
  required?: boolean;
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
      required,
    }),
    [id, hint, error, required],
  );
  return (
    <FieldControlContext.Provider value={field}>
      {settings ? (
        <div className="min-w-0 space-y-(--space-related) py-2">
          <Label htmlFor={id} required={required}>
            {label}
          </Label>
          <div className="flex min-w-0 items-center gap-2 *:min-w-0">{children}</div>
          {hint && <Hint id={`${id}-hint`}>{hint}</Hint>}
          {error && <FieldError id={`${id}-error`}>{error}</FieldError>}
        </div>
      ) : (
        <Row className="flex-col items-stretch gap-(--space-related) py-2 sm:flex-row sm:items-center sm:justify-between sm:gap-4">
          <RowLabel id={id} label={label} hint={hint} error={error} required={required} />
          <div className="flex shrink-0 items-center gap-2 *:min-w-0 sm:w-72 sm:justify-end">
            {children}
          </div>
        </Row>
      )}
    </FieldControlContext.Provider>
  );
}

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
  muted?: boolean;
  error?: string;
  onOpen: () => void;
}) {
  return (
    <Row icon={icon}>
      <PlainButton
        type="button"
        id={id}
        onClick={onOpen}
        aria-describedby={error ? `${id}-error` : undefined}
        className="flex min-h-12 w-full min-w-0 items-center gap-3 rounded-control text-left focus-inset"
      >
        <span className={cn("shrink-0 text-sm", muted && "text-muted-foreground")}>{label}</span>
        {error ? (
          <span className="flex min-w-0 flex-1 justify-end text-right">
            <FieldError id={`${id}-error`}>{error}</FieldError>
          </span>
        ) : (
          <span className="min-w-0 flex-1 truncate text-right text-sm text-muted-foreground">
            {value}
          </span>
        )}
        <CaretRightIcon aria-hidden="true" className="size-3.5 shrink-0 text-muted-foreground" />
      </PlainButton>
    </Row>
  );
}

/** Label left, switch right. `plain` drops the row's hairline and padding, for forms without rows. */
export function SwitchRow({
  id,
  icon,
  label,
  hint,
  aside,
  plain = false,
  className,
  labelClassName,
  checked,
  disabled,
  onCheckedChange,
}: {
  id?: string;
  icon?: PhosphorIcon;
  label: string;
  /** Only for a consequence the label does not make obvious. */
  hint?: string;
  /** Beside the label, such as an `InfoHint`. */
  aside?: React.ReactNode;
  plain?: boolean;
  className?: string;
  labelClassName?: string;
  checked: boolean;
  disabled?: boolean;
  onCheckedChange: (checked: boolean) => void;
}) {
  const generated = useId();
  const switchId = id ?? generated;
  const settings = useContext(VariantContext) === "settings";
  const name = (
    <Label
      htmlFor={switchId}
      className={cn("min-w-0 font-normal", !plain && (hint ? "pt-2" : "py-2"), labelClassName)}
    >
      {label}
    </Label>
  );
  const content = (
    <>
      <div className="min-w-0">
        {aside ? (
          <div className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1">
            {name}
            {aside}
          </div>
        ) : (
          name
        )}
        {hint && (
          <Hint
            id={`${switchId}-hint`}
            className={cn(!plain && "pb-2", (plain || settings) && "mt-1")}
          >
            {hint}
          </Hint>
        )}
      </div>
      <Switch
        id={switchId}
        checked={checked}
        disabled={disabled}
        onCheckedChange={onCheckedChange}
        aria-describedby={hint ? `${switchId}-hint` : undefined}
      />
    </>
  );
  return plain ? (
    <div className={cn("flex items-center justify-between gap-4", className)}>{content}</div>
  ) : (
    <Row icon={icon} className={cn("justify-between", className)}>
      {content}
    </Row>
  );
}

/** Box first. For a yes or no that waits for the form's own button, such as Save or Create. */
export function CheckboxRow({
  id,
  icon,
  label,
  hint,
  aside,
  framed = false,
  className,
  labelClassName,
  checked,
  disabled,
  onCheckedChange,
}: {
  id?: string;
  icon?: PhosphorIcon;
  label: string;
  /** Only for a consequence the label does not make obvious. */
  hint?: string;
  /** Beside the label, such as an `InfoHint`. */
  aside?: React.ReactNode;
  /** A row of a `RowGroup`, with its hairline and padding. */
  framed?: boolean;
  className?: string;
  labelClassName?: string;
  checked: boolean;
  disabled?: boolean;
  onCheckedChange: (checked: boolean) => void;
}) {
  const generated = useId();
  const boxId = id ?? generated;
  const content = (
    <div className={cn("flex min-w-0 items-start gap-2", framed ? "py-2" : className)}>
      <Checkbox
        id={boxId}
        checked={checked}
        disabled={disabled}
        onCheckedChange={(next) => onCheckedChange(next === true)}
        aria-describedby={hint ? `${boxId}-hint` : undefined}
      />
      <div className="min-w-0 space-y-1">
        <div className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1">
          <Label htmlFor={boxId} className={cn("font-normal", labelClassName)}>
            {label}
          </Label>
          {aside}
        </div>
        {hint && <Hint id={`${boxId}-hint`}>{hint}</Hint>}
      </div>
    </div>
  );
  return framed ? (
    <Row icon={icon} className={className}>
      {content}
    </Row>
  ) : (
    content
  );
}

export function ChoiceRow({
  label,
  hint,
  className,
  ...input
}: {
  label: string;
  hint?: string;
  /** The mark is drawn from it, so an uncontrolled row would never look chosen. */
  checked: boolean;
} & Omit<React.ComponentProps<"input">, "checked" | "defaultChecked">) {
  // Round marks pick one, square marks pick any.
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
          {hint && <span className="type-meta">{hint}</span>}
        </span>
      </label>
    </div>
  );
}
