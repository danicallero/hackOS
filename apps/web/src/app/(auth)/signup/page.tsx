"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useEffect, useMemo, useRef, useState } from "react";
import { useForm } from "react-hook-form";
import { z } from "zod";
import { accountShape, CredentialFields, passwordsMatch } from "@/components/auth/account-fields";
import { AuthCard, AuthCardFooter } from "@/components/auth/auth-card";
import { AuthLanguageSelect, AuthNameFields } from "@/components/auth/auth-fields";
import { AuthForm } from "@/components/auth/auth-form";
import { StepBack, useFormSteps } from "@/components/auth/form-steps";
import { CheckboxRow } from "@/components/common/form-rows";
import { Button } from "@/components/ui/button";
import { Spinner } from "@/components/ui/spinner";
import { useVerificationResend } from "@/hooks/use-verification-resend";
import { signIn, signUp } from "@/lib/auth-client";
import { handedOverEmail } from "@/lib/card-handover";
import { type Translate, useLocale } from "@/lib/i18n";
import { safeReturnPath, withReturnPath } from "@/lib/return-path";
import { useSessionContext } from "@/lib/session";

type Step = "credentials" | "name";

function signupShape(t: Translate) {
  return { ...accountShape(t), email: z.string().email(t("validEmail")) };
}

type Values = z.infer<z.ZodObject<ReturnType<typeof signupShape>>>;

function signupSchema(t: Translate, step: Step) {
  const shape = signupShape(t);
  const { email, password, confirmPassword } = shape;
  return step === "credentials"
    ? z
        .object({ email, password, confirmPassword })
        .passthrough()
        .refine(...passwordsMatch(t))
    : z.object(shape).refine(...passwordsMatch(t));
}

/** Refusals the person can only fix in the first step. */
const CREDENTIAL_ERRORS = new Set(["INVALID_EMAIL", "PASSWORD_TOO_SHORT", "PASSWORD_TOO_LONG"]);

type AuthError = { code?: string; status?: number; message?: string };

/** H1 */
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
    // Enumeration-safe (H1).
    return t("couldNotCreateAccount");
  }
  return t("couldNotCreateAccount");
}

function SignUpInner() {
  const router = useRouter();
  const { status, refresh } = useSessionContext();
  const { t, language } = useLocale();
  // Carried through verification so the applicant lands back there (#188).
  const rawNext = useSearchParams().get("next");
  const next = safeReturnPath(rawNext, "");
  const [submittedEmail, setSubmittedEmail] = useState<string | null>(null);
  // Memory only, for signing in if they verify later.
  const submittedPassword = useRef("");
  const [continuing, setContinuing] = useState(false);
  const [promotionalMail, setPromotionalMail] = useState(false);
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
  // The address and password come first: they are the fields shared with sign-in.
  const steps = useFormSteps<Step>(["credentials", "name"]);
  const { step } = steps;
  const schema = useMemo(
    () => signupSchema(t, step) as unknown as z.ZodType<Values, Values>,
    [t, step],
  );
  const form = useForm<Values>({
    mode: "onBlur",
    reValidateMode: "onBlur",
    resolver: zodResolver(schema),
    defaultValues: {
      name: "",
      surname: "",
      email: handedOverEmail(),
      password: "",
      confirmPassword: "",
    },
  });

  useEffect(() => {
    if (status === "authenticated") router.replace(next || "/event");
  }, [status, router, next]);

  if (status === "loading" || status === "authenticated") {
    return (
      <div className="flex justify-center py-10">
        <Spinner className="size-6" label={t("loading")} />
      </div>
    );
  }

  async function onSubmit(values: Values) {
    if (!steps.last) return steps.next();
    // H1: an existing email also gets the generic success.
    const { error } = await signUp.email({
      email: values.email,
      password: values.password,
      name: values.name,
      surname: values.surname,
      language,
      promotionalMail,
      // The API decodes this back into `next` on /verify-email (#188).
      ...(verificationCallbackURL ? { callbackURL: verificationCallbackURL } : {}),
    });
    if (error && error.status !== 200) {
      form.setError("root", { message: localizedSignUpError(error, t) });
      if (error.code && CREDENTIAL_ERRORS.has(error.code.toUpperCase())) steps.restart();
      return;
    }
    submittedPassword.current = values.password;
    setSubmittedEmail(values.email);
  }

  async function continueUnverified() {
    if (!submittedEmail) return;
    setContinuing(true);
    try {
      const result = await signIn.email({
        email: submittedEmail,
        password: submittedPassword.current,
      });
      if (result.error) throw new Error();
      await refresh();
      router.push(next || "/event");
    } catch {
      router.push(withReturnPath("/login", next));
    }
  }

  if (submittedEmail) {
    return (
      <AuthCard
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
            className="align-baseline"
            disabled={cooldown > 0 || resending}
            onClick={() => void resend()}
            loading={resending}
          >
            {cooldown > 0 ? t("resendIn", { seconds: cooldown }) : t("resendVerification")}
          </Button>
        </p>
        <Button
          type="button"
          variant="outline"
          className="w-full"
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
      key={step}
      title={t(steps.first ? "createYourAccount" : "signUpNameTitle")}
      header={steps.progress}
      footer={
        steps.first ? (
          <AuthCardFooter href={withReturnPath("/login", next || null)}>
            {t("signIn")}
          </AuthCardFooter>
        ) : (
          <StepBack onBack={steps.back} />
        )
      }
    >
      <AuthForm
        form={form}
        onSubmit={onSubmit}
        submit={t(steps.last ? "createAccount" : "continue")}
        legal={steps.last}
      >
        {steps.panel("credentials", <CredentialFields control={form.control} />)}
        {steps.panel(
          "name",
          <>
            <AuthNameFields control={form.control} nameKey="name" surnameKey="surname" />
            <AuthLanguageSelect />
            <CheckboxRow
              label={t("signUpPromotionalMail")}
              checked={promotionalMail}
              onCheckedChange={setPromotionalMail}
            />
          </>,
        )}
      </AuthForm>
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
