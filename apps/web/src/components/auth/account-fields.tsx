"use client";

import type { ReactNode } from "react";
import type { Control, FieldValues } from "react-hook-form";
import { z } from "zod";
import { AuthEmailField, AuthPasswordField } from "@/components/auth/auth-fields";
import type { Translate } from "@/lib/i18n";
import { useLocale } from "@/lib/i18n";
import { passwordSchema } from "@/lib/password-schema";

export function accountShape(t: Translate) {
  return {
    name: z.string().min(1, t("required")).max(200),
    surname: z.string().min(1, t("required")).max(200),
    password: passwordSchema(t),
    confirmPassword: z.string(),
  };
}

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

interface CredentialProps<T extends FieldValues> {
  control: Control<T>;
  emailLocked?: boolean;
  emailHint?: ReactNode;
}

/** Place inside a `Form` whose values extend `accountShape`. */
export function CredentialFields<T extends FieldValues>({
  control,
  emailLocked,
  emailHint,
}: CredentialProps<T>) {
  const { t } = useLocale();
  // The field names are fixed by `accountShape`; the control is generic only to accept any superset.
  const fields = control as unknown as Control<AccountFormValues>;
  return (
    <>
      <AuthEmailField
        control={fields}
        name="email"
        label={t("email")}
        readOnly={emailLocked}
        hint={emailHint}
      />
      <AuthPasswordField
        control={fields}
        name="password"
        label={t("password")}
        labelAction={<span className="type-meta">{t("atLeastEight")}</span>}
      />
      <AuthPasswordField control={fields} name="confirmPassword" label={t("confirmPassword")} />
    </>
  );
}

interface AccountFormValues extends FieldValues {
  email: string;
  name: string;
  surname: string;
  password: string;
  confirmPassword: string;
}
