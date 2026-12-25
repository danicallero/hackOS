"use client";

import { Fragment, type ReactNode, useId, useState } from "react";
import { FieldError } from "@/components/ui/field-error";
import { Label } from "@/components/ui/label";
import { type MessageKey, useLocale } from "@/lib/i18n";
import { cn } from "@/lib/utils";
import { MatrixRow, type PlaygroundValues, Preview } from "./doc-kit";

export interface FieldProps {
  id: string;
  "aria-describedby"?: string;
  "aria-required"?: true;
}

export function Field({
  label,
  error,
  required = false,
  className,
  children,
}: {
  label: string;
  error?: string;
  required?: boolean;
  className?: string;
  children: (field: FieldProps) => ReactNode;
}) {
  const id = useId();
  const { language } = useLocale();
  return (
    <div className={cn("w-full min-w-0 max-w-sm space-y-2", className)}>
      <Label htmlFor={id} required={required}>
        {label}
      </Label>
      <Fragment key={language}>
        {children({
          id,
          "aria-describedby": error ? `${id}-error` : undefined,
          "aria-required": required || undefined,
        })}
      </Fragment>
      {error && <FieldError id={`${id}-error`}>{error}</FieldError>}
    </div>
  );
}

const STATE_PROPS = {
  default: {},
  "aria-invalid": { "aria-invalid": true },
  readOnly: { readOnly: true },
  disabled: { disabled: true },
} as const;

export type FieldState = keyof typeof STATE_PROPS;

type StateProps = FieldProps & { "aria-invalid"?: true; readOnly?: true; disabled?: true };

export function FieldStates({
  label,
  error = "designSystemSampleError",
  states = ["default", "aria-invalid", "disabled"],
  children,
}: {
  label: MessageKey;
  error?: MessageKey;
  states?: readonly FieldState[];
  children: (field: StateProps, state: FieldState) => ReactNode;
}) {
  const { t } = useLocale();
  return (
    <Preview className="block space-y-6">
      {states.map((state) => (
        <MatrixRow key={state} label={state}>
          <Field label={t(label)} error={state === "aria-invalid" ? t(error) : undefined}>
            {(field) => children({ ...field, ...STATE_PROPS[state] }, state)}
          </Field>
        </MatrixRow>
      ))}
    </Preview>
  );
}

/** A field whose `aria-invalid` and `disabled` the reader switches; an invalid one says why. */
export function FieldPlayground({
  label,
  error = "designSystemSampleError",
  values,
  children,
}: {
  label: MessageKey;
  error?: MessageKey;
  values: PlaygroundValues;
  children: (field: FieldProps & { "aria-invalid": boolean; disabled: boolean }) => ReactNode;
}) {
  const { t } = useLocale();
  const invalid = values["aria-invalid"] === true;
  return (
    <Field label={t(label)} error={invalid ? t(error) : undefined}>
      {(field) =>
        children({ ...field, "aria-invalid": invalid, disabled: values.disabled === true })
      }
    </Field>
  );
}

interface HeldProps<T> {
  initial: T;
  children: (value: T, setValue: (value: T) => void) => ReactNode;
}

/** Keeps the value of a controlled example; a new language starts it again with translated text. */
export function Held<T>(props: HeldProps<T>) {
  const { language } = useLocale();
  return <HeldValue key={language} {...props} />;
}

function HeldValue<T>({ initial, children }: HeldProps<T>) {
  const [value, setValue] = useState(initial);
  return children(value, setValue);
}
