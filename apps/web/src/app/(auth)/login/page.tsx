"use client";

import { UI_TEST_IDS } from "@hackos/shared/ui-test-ids";
import { zodResolver } from "@hookform/resolvers/zod";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useEffect, useState } from "react";
import { useForm, useWatch } from "react-hook-form";
import { z } from "zod";
import { AuthCard, AuthCardFooter } from "@/components/auth/auth-card";
import { AuthEmailField, AuthFormError, AuthPasswordField } from "@/components/auth/auth-fields";
import { Spinner } from "@/components/common/spinner";
import { SubmitButton } from "@/components/common/submit-button";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Form } from "@/components/ui/form";
import { signIn } from "@/lib/auth-client";
import { API_URL } from "@/lib/env";
import { type Translate, useLocale } from "@/lib/i18n";
import { resetOnboardingOffered } from "@/lib/onboarding";
import {
  type AccountRemovalProgress,
  clearAccountRemovalProgress,
  readAccountRemovalProgress,
} from "@/lib/privacy-removal";
import { safeReturnPath, withReturnPath } from "@/lib/return-path";
import { useSessionContext } from "@/lib/session";

type Values = { email: string; password: string };

type AuthError = { code?: string; status?: number; message?: string };

/** Keep Better Auth details in diagnostics while presenting stable H4 copy. */
function localizedSignInError(error: AuthError, t: Translate): string {
  const code = error.code?.toUpperCase();
  console.error("[auth:sign-in] request failed", {
    code,
    status: error.status,
    error,
  });

  if (code === "INVALID_EMAIL_OR_PASSWORD" || error.status === 401) {
    return t("incorrectCredentials");
  }
  if (code === "EMAIL_NOT_VERIFIED") return t("emailNotVerified");
  if (code === "INVALID_EMAIL") return t("validEmail");
  return t("couldNotSignIn");
}

function LoginInner() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const rawNext = searchParams.get("next");
  // An email-bound invitation fixes the account that may sign in.
  const lockedEmail = searchParams.get("email");
  const next = safeReturnPath(rawNext);
  const { status, refresh } = useSessionContext();
  const { t } = useLocale();
  const [removalProgress, setRemovalProgress] = useState<AccountRemovalProgress | null>(null);
  const form = useForm<Values>({
    mode: "onBlur",
    reValidateMode: "onBlur",
    resolver: zodResolver(
      z.object({
        email: z.string().email(t("validEmail")),
        password: z.string().min(1, t("required")),
      }),
    ),
    defaultValues: { email: lockedEmail ?? "", password: "" },
  });

  const emailValue = useWatch({ control: form.control, name: "email" });

  // Already signed in: bounce straight to the destination instead of showing
  // the form again — /login isn't admin-only, any signed-in user lands here.
  useEffect(() => {
    if (status !== "authenticated") return;
    // API paths (the GitHub callback) live on the API origin: navigate there with a full load.
    if (next.startsWith("/api/")) window.location.assign(`${API_URL}${next}`);
    else router.replace(next);
  }, [status, next, router]);

  useEffect(() => {
    setRemovalProgress(readAccountRemovalProgress());
  }, []);

  function dismissRemovalProgress() {
    clearAccountRemovalProgress();
    setRemovalProgress(null);
  }

  if (status === "loading" || status === "authenticated") {
    return (
      <div className="flex justify-center py-10">
        <Spinner className="size-6" />
      </div>
    );
  }

  async function onSubmit(values: Values) {
    const { error } = await signIn.email({
      email: values.email,
      password: values.password,
    });
    if (error) {
      form.setError("root", { message: localizedSignInError(error, t) });
      return;
    }
    resetOnboardingOffered();
    await refresh();
    // The authenticated-status effect above owns the post-login transition
    // (including ?next). A second push here can race a pending sign-out route.
  }

  const forgotHref = withReturnPath(
    emailValue ? `/forgot-password?email=${encodeURIComponent(emailValue)}` : "/forgot-password",
    rawNext,
  );

  return (
    <AuthCard
      title={t("signIn")}
      footer={
        <AuthCardFooter lead={t("newToHackos")} href={withReturnPath("/signup", rawNext)}>
          {t("createAccount")}
        </AuthCardFooter>
      }
    >
      <Form {...form}>
        <form onSubmit={form.handleSubmit(onSubmit)} className="space-y-4">
          {removalProgress ? (
            <Alert>
              <AlertDescription>
                <p>
                  {removalProgress.status === "pending_exit"
                    ? t("accountRemovalPendingExit")
                    : removalProgress.status === "device_cleanup_pending"
                      ? t("accountRemovalDeviceCleanupPending")
                      : t("accountRemovalPending")}
                </p>
                <div className="flex flex-wrap gap-x-3 gap-y-1">
                  <Link href="/privacy" className="underline underline-offset-2">
                    {t("privacyPolicy")}
                  </Link>
                  <Button
                    type="button"
                    variant="link"
                    size="xs"
                    className="text-inherit"
                    onClick={dismissRemovalProgress}
                  >
                    {t("dismiss")}
                  </Button>
                </div>
              </AlertDescription>
            </Alert>
          ) : null}
          <AuthFormError
            message={form.formState.errors.root?.message}
            testId={UI_TEST_IDS.auth.error}
          />
          <AuthEmailField
            control={form.control}
            name="email"
            label={t("email")}
            readOnly={lockedEmail !== null}
            testId={UI_TEST_IDS.auth.email}
          />
          <AuthPasswordField
            control={form.control}
            name="password"
            label={t("password")}
            autoComplete="current-password"
            testId={UI_TEST_IDS.auth.password}
            labelAction={
              <Link
                href={forgotHref}
                className="text-muted-foreground text-xs underline underline-offset-4"
              >
                {t("forgotPassword")}
              </Link>
            }
          />
          <SubmitButton
            data-testid={UI_TEST_IDS.auth.submit}
            className="w-full"
            pending={form.formState.isSubmitting}
          >
            {t("signIn")}
          </SubmitButton>
        </form>
      </Form>
    </AuthCard>
  );
}

export default function LoginPage() {
  return (
    <Suspense>
      <LoginInner />
    </Suspense>
  );
}
