"use client";

import type { ReactNode } from "react";
import type { Control, FieldValues } from "react-hook-form";
import { z } from "zod";
import {
  AuthEmailField,
  AuthLanguageField,
  AuthNameFields,
  AuthPasswordField,
} from "@/components/auth/auth-fields";
import type { Translate } from "@/lib/i18n";
import { useLocale } from "@/lib/i18n";
import { passwordSchema } from "@/lib/password-schema";

/** Zod shape of the identity fields every account-creating form collects. */
export function accountShape(t: Translate) {
  return {
    name: z.string().min(1, t("required")).max(200),
    surname: z.string().min(1, t("required")).max(200),
    password: passwordSchema(t),
    confirmPassword: z.string(),
    language: z.enum(["en", "es", "gl"]),
  };
}

/** Spread into `.refine(...)` on a schema built from `accountShape`. */
export function passwordsMatch(
  t: Translate,
): [
  (values: { password: string; confirmPassword: string }) => boolean,
  { message: string; path: string[] },
] {
  return [
    (values) => values.password === values.confirmPassword,
    { message: t("passwordsDontMatch"), path: ["confirmPassword"] },
  ];
}

/**
 * The one account-creation field set (sign up, invite claim): optional email,
 * name, password pair, language. Extra fields that belong beside the language
 * (shirt size) go in `children`. Place inside a `Form` whose values extend
 * `accountShape`.
 */
export function AccountFields<T extends FieldValues>({
  control,
  showEmail = true,
  emailHint,
  children,
}: {
  control: Control<T>;
  showEmail?: boolean;
  emailHint?: ReactNode;
  children?: ReactNode;
}) {
  const { t } = useLocale();
  // The form's field names are fixed by `accountShape`; the control is generic only to accept any superset.
  const fields = control as unknown as Control<AccountFormValues>;
  return (
    <>
      {showEmail && (
        <AuthEmailField control={fields} name="email" label={t("email")} hint={emailHint} />
      )}
      <AuthNameFields control={fields} nameKey="name" surnameKey="surname" />
      <div className="grid gap-3 sm:grid-cols-2">
        <AuthPasswordField control={fields} name="password" label={t("password")} />
        <AuthPasswordField control={fields} name="confirmPassword" label={t("confirmPassword")} />
      </div>
      <div className="grid items-start gap-3 sm:grid-cols-2">
        <AuthLanguageField control={fields} name="language" />
        {children}
      </div>
    </>
  );
}

interface AccountFormValues extends FieldValues {
  email: string;
  name: string;
  surname: string;
  password: string;
  confirmPassword: string;
  language: "en" | "es" | "gl";
}
