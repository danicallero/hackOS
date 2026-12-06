"use client";

import type { ComponentProps } from "react";
import type { Control, FieldPath, FieldValues } from "react-hook-form";
import { ContextualError } from "@/components/common/contextual-error";
import { FormControl, FormField, FormItem, FormLabel, FormMessage } from "@/components/ui/form";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { useShirtSizes } from "@/hooks/use-shirt-sizes";
import { useLocale } from "@/lib/i18n";

/** Value of the "not set" option; strip it before sending. */
export const NO_SHIRT_SIZE = "__none__";

/** The event's shirt sizes with a "not set" option and its own load-error retry. */
export function ShirtSizeSelect({
  value,
  onValueChange,
  ...triggerProps
}: {
  value: string;
  onValueChange: (value: string) => void;
} & Omit<ComponentProps<typeof SelectTrigger>, "value" | "onChange">) {
  const { t } = useLocale();
  const { sizes, error, reload } = useShirtSizes();
  return (
    <>
      {error ? <ContextualError message={t("couldNotLoadDictionary")} onRetry={reload} /> : null}
      <Select value={value} onValueChange={onValueChange}>
        <SelectTrigger className="w-full" {...triggerProps}>
          <SelectValue placeholder={t("notSet")} />
        </SelectTrigger>
        <SelectContent>
          <SelectItem value={NO_SHIRT_SIZE}>{t("notSet")}</SelectItem>
          {sizes.map((size) => (
            <SelectItem key={size} value={size}>
              {size}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </>
  );
}

export function ShirtSizeField<T extends FieldValues>({
  control,
  name,
}: {
  control: Control<T>;
  name: FieldPath<T>;
}) {
  const { t } = useLocale();
  return (
    <FormField
      control={control}
      name={name}
      render={({ field }) => (
        <FormItem>
          <FormLabel>{t("shirtSize")}</FormLabel>
          <FormControl>
            <ShirtSizeSelect value={field.value} onValueChange={field.onChange} />
          </FormControl>
          <FormMessage />
        </FormItem>
      )}
    />
  );
}
