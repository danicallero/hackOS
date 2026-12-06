"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { Suspense, useEffect, useMemo, useRef, useState } from "react";
import { useForm } from "react-hook-form";
import { z } from "zod";
import { AuthCard, AuthCardFooter } from "@/components/auth/auth-card";
import { AuthEmailField, AuthFormError } from "@/components/auth/auth-fields";
import { SubmitButton } from "@/components/common/submit-button";
import { Form } from "@/components/ui/form";
import { authClient } from "@/lib/auth-client";
import { type Translate, useLocale } from "@/lib/i18n";
import { withReturnPath } from "@/lib/return-path";

function forgotPasswordSchema(t: Translate) {
  return z.object({ email: z.string().email(t("validEmail")) });
}
type Values = z.infer<ReturnType<typeof forgotPasswordSchema>>;

function ForgotPasswordForm() {
  const params = useSearchParams();
  const rawNext = params.get("next");
  const { t } = useLocale();
  const [sent, setSent] = useState(false);
  const confirmationHeading = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    if (sent) confirmationHeading.current?.focus();
  }, [sent]);
  const schema = useMemo(() => forgotPasswordSchema(t), [t]);
  const form = useForm<Values>({
    mode: "onBlur",
    reValidateMode: "onBlur",
    resolver: zodResolver(schema),
    // QoL: prefill with the email carried over from the sign-in screen.
    defaultValues: { email: params.get("email") ?? "" },
  });

  async function onSubmit(values: Values) {
    // H5: the response is identical whether or not the email exists — never
    // reveal registration status. We always show the confirmation.
    // Carries the interrupted destination through to /reset-password so it
    // can hand it to /login after the new password is set (#188).
    try {
      const { error } = await authClient.requestPasswordReset({
        email: values.email,
        redirectTo: withReturnPath(`${window.location.origin}/reset-password`, rawNext),
      });
      if (error) {
        form.setError("root", { message: t("couldNotSendResetEmail") });
        return;
      }
      setSent(true);
    } catch {
      form.setError("root", { message: t("couldNotSendResetEmail") });
    }
  }

  if (sent) {
    return (
      <AuthCard
        centered
        title={t("checkEmail")}
        headingRef={confirmationHeading}
        description={t("resetEmailSent")}
      >
        <Link
          href={withReturnPath("/login", rawNext)}
          className="text-sm underline underline-offset-4"
        >
          {t("backToSignIn")}
        </Link>
      </AuthCard>
    );
  }

  return (
    <AuthCard
      title={t("resetPassword")}
      footer={<AuthCardFooter href="/login">{t("signIn")}</AuthCardFooter>}
    >
      <Form {...form}>
        <form onSubmit={form.handleSubmit(onSubmit)} className="space-y-4">
          <AuthFormError message={form.formState.errors.root?.message} />
          <AuthEmailField control={form.control} name="email" label={t("email")} />
          <SubmitButton className="w-full" pending={form.formState.isSubmitting}>
            {t("sendResetLink")}
          </SubmitButton>
        </form>
      </Form>
    </AuthCard>
  );
}

export default function ForgotPasswordPage() {
  return (
    <Suspense>
      <ForgotPasswordForm />
    </Suspense>
  );
}
