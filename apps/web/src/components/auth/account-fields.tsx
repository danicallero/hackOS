"use client";

import type { ReactNode } from "react";
import type { Control, FieldValues } from "react-hook-form";
import { z } from "zod";
import {
  AuthEmailField,
  AuthLanguageSelect,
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
 * The one account-creation field set (sign up, invite claim): name, surname,
 * the credentials and the language. Place inside a `Form` whose values extend `accountShape`.
 */
export function AccountFields<T extends FieldValues>(props: CredentialProps<T>) {
  // The form's field names are fixed by `accountShape`; the control is generic only to accept any superset.
  const fields = props.control as unknown as Control<AccountFormValues>;
  return (
    <>
      <AuthNameFields control={fields} nameKey="name" surnameKey="surname" />
      <CredentialFields {...props} />
      <AuthLanguageSelect />
    </>
  );
}

interface CredentialProps<T extends FieldValues> {
  control: Control<T>;
  emailLocked?: boolean;
  emailHint?: ReactNode;
}

/** Email and password pair, on its own where the claim asks for the name first. */
export function CredentialFields<T extends FieldValues>({
  control,
  emailLocked,
  emailHint,
}: CredentialProps<T>) {
  const { t } = useLocale();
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
      <div className="grid items-start gap-3 sm:grid-cols-2">
        <AuthPasswordField
          control={fields}
          name="password"
          label={t("password")}
          hint={t("atLeastEight")}
        />
        <AuthPasswordField control={fields} name="confirmPassword" label={t("confirmPassword")} />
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
}
