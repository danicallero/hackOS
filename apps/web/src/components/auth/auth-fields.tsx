"use client";

import { type ReactNode, useId } from "react";
import type { Control, FieldPath, FieldValues } from "react-hook-form";
import { PasswordInput } from "@/components/common/password-input";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { FormControl, FormField, FormItem, FormLabel, FormMessage } from "@/components/ui/form";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { LANGS, languageName, useLocale } from "@/lib/i18n";

import type { Language } from "@/lib/types";

interface FieldProps<T extends FieldValues> {
  control: Control<T>;
  name: FieldPath<T>;
}

export function AuthTextField<T extends FieldValues>({
  control,
  name,
  label,
  type = "text",
  autoComplete,
  readOnly,
  testId,
  hint,
}: FieldProps<T> & {
  label: string;
  type?: "text" | "email";
  autoComplete?: string;
  readOnly?: boolean;
  testId?: string;
  hint?: ReactNode;
}) {
  return (
    <FormField
      control={control}
      name={name}
      render={({ field }) => (
        <FormItem>
          <FormLabel>{label}</FormLabel>
          <FormControl>
            <Input
              data-testid={testId}
              type={type}
              autoComplete={autoComplete}
              readOnly={readOnly}
              className={readOnly ? "bg-muted text-muted-foreground" : undefined}
              {...field}
            />
          </FormControl>
          {hint ? <p className="text-muted-foreground text-xs">{hint}</p> : null}
          <FormMessage />
        </FormItem>
      )}
    />
  );
}

export function AuthEmailField<T extends FieldValues>(
  props: FieldProps<T> & { label: string; readOnly?: boolean; testId?: string; hint?: ReactNode },
) {
  return <AuthTextField {...props} type="email" autoComplete="email" />;
}

export function AuthPasswordField<T extends FieldValues>({
  control,
  name,
  label,
  autoComplete = "new-password",
  testId,
  labelAction,
  hint,
}: FieldProps<T> & {
  label: string;
  autoComplete?: "new-password" | "current-password";
  testId?: string;
  labelAction?: ReactNode;
  hint?: ReactNode;
}) {
  return (
    <FormField
      control={control}
      name={name}
      render={({ field, fieldState }) => (
        <FormItem>
          {labelAction ? (
            <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
              <FormLabel>{label}</FormLabel>
              {labelAction}
            </div>
          ) : (
            <FormLabel>{label}</FormLabel>
          )}
          <FormControl>
            <PasswordInput data-testid={testId} autoComplete={autoComplete} {...field} />
          </FormControl>
          {hint && !fieldState.error ? (
            <p className="text-muted-foreground text-xs">{hint}</p>
          ) : null}
          <FormMessage />
        </FormItem>
      )}
    />
  );
}

export function AuthNameFields<T extends FieldValues>({
  control,
  nameKey,
  surnameKey,
}: {
  control: Control<T>;
  nameKey: FieldPath<T>;
  surnameKey: FieldPath<T>;
}) {
  const { t } = useLocale();
  return (
    <div className="grid gap-3 sm:grid-cols-2">
      <AuthTextField control={control} name={nameKey} label={t("name")} autoComplete="given-name" />
      <AuthTextField
        control={control}
        name={surnameKey}
        label={t("surname")}
        autoComplete="family-name"
      />
    </div>
  );
}

/**
 * H7/H10: account creation saves the locale itself as the preference, so it is not a form value.
 */
export function AuthLanguageSelect() {
  const { t, language, setLanguage } = useLocale();
  const id = useId();
  return (
    <div className="grid gap-2">
      <Label htmlFor={id}>{t("language")}</Label>
      <Select value={language} onValueChange={(value) => setLanguage(value as Language)}>
        <SelectTrigger id={id} className="w-full">
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          {LANGS.map((code) => (
            <SelectItem key={code} value={code}>
              {languageName(code)}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </div>
  );
}

export function AuthFormError({ message, testId }: { message?: string; testId?: string }) {
  if (!message) return null;
  return (
    <Alert data-testid={testId} variant="destructive" role="alert">
      <AlertDescription>{message}</AlertDescription>
    </Alert>
  );
}
