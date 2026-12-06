"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useEffect, useMemo, useRef, useState } from "react";
import { useForm } from "react-hook-form";
import { z } from "zod";
import { AuthCard, AuthCardFooter } from "@/components/auth/auth-card";
import {
  AuthEmailField,
  AuthFormError,
  AuthLanguageField,
  AuthNameFields,
  AuthPasswordField,
} from "@/components/auth/auth-fields";
import { Spinner } from "@/components/common/spinner";
import { SubmitButton } from "@/components/common/submit-button";
import { Button } from "@/components/ui/button";
import { Form } from "@/components/ui/form";
import { useVerificationResend } from "@/hooks/use-verification-resend";
import { signIn, signUp } from "@/lib/auth-client";
import { type Translate, useLocale } from "@/lib/i18n";
import { passwordSchema } from "@/lib/password-schema";
import { safeReturnPath, withReturnPath } from "@/lib/return-path";
import { useSessionContext } from "@/lib/session";

function signupSchema(t: Translate) {
  return z
    .object({
      name: z.string().min(1, t("required")),
      surname: z.string().min(1, t("required")),
      email: z.string().email(t("validEmail")),
      password: passwordSchema(t),
      confirmPassword: z.string(),
      language: z.enum(["en", "es", "gl"]),
    })
    .refine((values) => values.password === values.confirmPassword, {
      message: t("passwordsDontMatch"),
      path: ["confirmPassword"],
    });
}

type Values = z.infer<ReturnType<typeof signupSchema>>;

type AuthError = { code?: string; status?: number; message?: string };

/** Keep Better Auth details in diagnostics while preserving H1's generic copy. */
function localizedSignUpError(error: AuthError, t: Translate): string {
  const code = error.code?.toUpperCase();
  console.error("[auth:sign-up] request failed", {
    code,
    status: error.status,
    error,
  });

  if (code === "INVALID_EMAIL") return t("validEmail");
  if (code === "PASSWORD_TOO_SHORT") return t("atLeastEight");
  if (code === "USER_ALREADY_EXISTS" || code === "USER_ALREADY_EXISTS_USE_ANOTHER_EMAIL") {
    // Keep duplicate-account responses enumeration-safe (H1).
    return t("couldNotCreateAccount");
  }
  return t("couldNotCreateAccount");
}

function SignUpInner() {
  const router = useRouter();
  const { status, refresh } = useSessionContext();
  const { t, language, setLanguage } = useLocale();
  // The application (or other same-origin destination) the visitor was
  // trying to reach — carried through verification so they land back there
  // instead of the schedule (#188: applicant return-path continuity).
  const rawNext = useSearchParams().get("next");
  const next = safeReturnPath(rawNext, "");
  const [submittedEmail, setSubmittedEmail] = useState<string | null>(null);
  // Kept in memory only, to sign the person in if they choose to verify later.
  const submittedPassword = useRef("");
  const [continuing, setContinuing] = useState(false);
  const confirmationHeading = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    if (submittedEmail) confirmationHeading.current?.focus();
  }, [submittedEmail]);
  const verificationCallbackURL = next
    ? `/verify-email?verified=1&next=${encodeURIComponent(next)}`
    : undefined;
  const { cooldown, resend, resending } = useVerificationResend(
    submittedEmail ?? "",
    verificationCallbackURL,
  );
  const schema = useMemo(() => signupSchema(t), [t]);
  const form = useForm<Values>({
    mode: "onBlur",
    reValidateMode: "onBlur",
    resolver: zodResolver(schema),
    defaultValues: {
      name: "",
      surname: "",
      email: "",
      password: "",
      confirmPassword: "",
      language,
    },
  });

  // The top-bar language switch carries into the field until the visitor sets it here.
  useEffect(() => {
    if (!form.getFieldState("language").isDirty) form.setValue("language", language);
  }, [language, form]);

  // Already signed in: no reason to show the sign-up form again.
  useEffect(() => {
    if (status === "authenticated") router.replace(next || "/event");
  }, [status, router, next]);

  if (status === "loading" || status === "authenticated") {
    return (
      <div className="flex justify-center py-10">
        <Spinner className="size-6" />
      </div>
    );
  }

  async function onSubmit(values: Values) {
    // Better Auth is enumeration-safe on sign-up (H1): whether or not the email
    // already exists, we get a generic success and show the same notice.
    const { error } = await signUp.email({
      email: values.email,
      password: values.password,
      name: values.name,
      surname: values.surname,
      language: values.language,
      // Carried through to the verification email's redirect (#188): the API
      // decodes this back into `next` on /verify-email.
      ...(verificationCallbackURL ? { callbackURL: verificationCallbackURL } : {}),
    });
    if (error && error.status !== 200) {
      form.setError("root", { message: localizedSignUpError(error, t) });
      return;
    }
    submittedPassword.current = values.password;
    setSubmittedEmail(values.email);
  }

  /** Verify later: sign in unverified and continue into the app, where the banner keeps asking. */
  async function continueUnverified() {
    if (!submittedEmail) return;
    setContinuing(true);
    try {
      const result = await signIn.email({
        email: submittedEmail,
        password: submittedPassword.current,
      });
      if (result.error) throw new Error(result.error.message);
      await refresh();
      router.push(next || "/event");
    } catch {
      router.push(withReturnPath("/login", next));
    }
  }

  if (submittedEmail) {
    return (
      <AuthCard
        centered
        title={t("checkInbox")}
        headingRef={confirmationHeading}
        description={t("verificationSent", { email: submittedEmail })}
        contentClassName="text-muted-foreground space-y-2 text-sm"
      >
        <p>{t("checkSpamFolder")}</p>
        <p>
          {t("didntGetIt")}{" "}
          <Button
            type="button"
            variant="link"
            size="xs"
            className="h-auto px-0 align-baseline"
            disabled={cooldown > 0 || resending}
            onClick={() => void resend()}
            loading={resending}
          >
            {cooldown > 0 ? t("resendIn", { seconds: cooldown }) : t("resendVerification")}
          </Button>
        </p>
        <Button
          type="button"
          variant="ghost"
          disabled={continuing}
          loading={continuing}
          onClick={() => void continueUnverified()}
        >
          {t("verifyLater")}
        </Button>
      </AuthCard>
    );
  }

  return (
    <AuthCard
      title={t("createYourAccount")}
      footer={
        <AuthCardFooter
          lead={t("alreadyHaveAccount")}
          href={withReturnPath("/login", next || null)}
        >
          {t("signIn")}
        </AuthCardFooter>
      }
    >
      <Form {...form}>
        <form onSubmit={form.handleSubmit(onSubmit)} className="space-y-4">
          <AuthNameFields control={form.control} nameKey="name" surnameKey="surname" />
          <AuthEmailField control={form.control} name="email" label={t("email")} />
          <AuthPasswordField control={form.control} name="password" label={t("password")} />
          <AuthPasswordField
            control={form.control}
            name="confirmPassword"
            label={t("confirmPassword")}
          />
          <AuthLanguageField control={form.control} name="language" />
          <AuthFormError message={form.formState.errors.root?.message} />
          <SubmitButton className="w-full" pending={form.formState.isSubmitting}>
            {t("createAccount")}
          </SubmitButton>
          <p className="text-muted-foreground text-pretty text-center text-xs leading-5">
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
        </form>
      </Form>
    </AuthCard>
  );
}

export default function SignUpPage() {
  return (
    <Suspense>
      <SignUpInner />
    </Suspense>
  );
}
