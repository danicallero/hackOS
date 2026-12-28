"use client";

import Link from "next/link";
import { type ReactNode, useRef } from "react";
import type { FieldValues, SubmitHandler, UseFormReturn } from "react-hook-form";
import { AuthFormError } from "@/components/auth/auth-fields";
import { useRejectionShake } from "@/components/auth/use-rejection-shake";
import { SubmitButton } from "@/components/common/submit-button";
import { Form } from "@/components/ui/form";
import { useLocale } from "@/lib/i18n";

export function AuthForm<T extends FieldValues>({
  form,
  onSubmit,
  submit,
  submitTestId,
  errorTestId,
  legal,
  children,
}: {
  form: UseFormReturn<T>;
  onSubmit: SubmitHandler<T>;
  submit: ReactNode;
  submitTestId?: string;
  errorTestId?: string;
  legal?: boolean;
  children: ReactNode;
}) {
  const { t } = useLocale();
  const element = useRef<HTMLFormElement>(null);
  const refusal = form.formState.errors.root as { message?: string } | undefined;
  useRejectionShake(element, refusal);
  return (
    <Form {...form}>
      <form ref={element} noValidate onSubmit={form.handleSubmit(onSubmit)} className="space-y-4">
        {children}
        <AuthFormError message={refusal?.message} testId={errorTestId} />
        <SubmitButton
          data-testid={submitTestId}
          className="w-full"
          pending={form.formState.isSubmitting}
        >
          {submit}
        </SubmitButton>
        {legal && (
          <p className="text-pretty text-center type-meta">
            {t("signUpLegalPrefix")}{" "}
            <Link className="text-foreground underline underline-offset-4" href="/terms">
              {t("termsAndConditions").toLocaleLowerCase()}
            </Link>{" "}
            {t("signUpLegalJoin")}{" "}
            <Link className="text-foreground underline underline-offset-4" href="/privacy">
              {t("privacyPolicy").toLocaleLowerCase()}
            </Link>
            .
          </p>
        )}
      </form>
    </Form>
  );
}
