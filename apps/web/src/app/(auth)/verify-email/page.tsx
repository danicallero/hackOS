"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useEffect, useMemo } from "react";
import { useForm } from "react-hook-form";
import { z } from "zod";
import { AuthCard } from "@/components/auth/auth-card";
import { SubmitButton } from "@/components/common/submit-button";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import {
  Form,
  FormControl,
  FormField,
  FormItem,
  FormLabel,
  FormMessage,
} from "@/components/ui/form";
import { Input } from "@/components/ui/input";
import { useEmailLinkToken } from "@/hooks/use-email-link-token";
import { useVerificationResend } from "@/hooks/use-verification-resend";
import { API_URL } from "@/lib/env";
import { type Translate, useLocale } from "@/lib/i18n";
import { safeReturnPath, withReturnPath } from "@/lib/return-path";
import { useSessionContext } from "@/lib/session";

function verifyEmailSchema(t: Translate) {
  return z.object({ email: z.string().email(t("validEmail")) });
}
type Values = z.infer<ReturnType<typeof verifyEmailSchema>>;

/**
 * H2: reusing a link is not an error, because Better Auth reports an already-verified account as
 * success.
 */
function messageForError(
  error: string | null,
  t: Translate,
): { title: string; body: string } | null {
  if (!error) return null;
  if (error === "TOKEN_EXPIRED") {
    return { title: t("verifyLinkExpiredTitle"), body: t("verifyLinkExpiredDesc") };
  }
  return { title: t("verifyLinkInvalidTitle"), body: t("verifyLinkInvalidDesc") };
}

function VerifyEmailInner() {
  const params = useSearchParams();
  const router = useRouter();
  const { t } = useLocale();
  const { me, refresh } = useSessionContext();
  const schema = useMemo(() => verifyEmailSchema(t), [t]);
  // On failure Better Auth appends `error` to the callback URL that already carries verified=1, so
  // the error wins.
  const errorInfo = messageForError(params.get("error"), t);
  const verified =
    !errorInfo && (params.get("verified") !== null || params.get("status") === "verified");
  // #188
  const rawNext = params.get("next");
  const next = safeReturnPath(rawNext, "/event");
  // Link scanners may GET the page; only the form POST verifies.
  const token = useEmailLinkToken(params.get("token"));
  const pendingCard =
    params.get("pending") !== null && !errorInfo && !verified && !params.get("token");

  const form = useForm<Values>({
    mode: "onBlur",
    reValidateMode: "onBlur",
    resolver: zodResolver(schema),
    defaultValues: { email: params.get("email") ?? "" },
  });
  // #188
  const { cooldown, error, resend, resending } = useVerificationResend(
    form.watch("email"),
    rawNext ? `/verify-email?verified=1&next=${encodeURIComponent(next)}` : undefined,
  );

  // autoSignInAfterVerification created a session that the app has not read yet.
  useEffect(() => {
    if (verified) void refresh();
  }, [verified, refresh]);
  const alreadyVerified = pendingCard && me?.emailVerified;
  useEffect(() => {
    if (alreadyVerified) router.replace(next);
  }, [alreadyVerified, router, next]);

  if (pendingCard && me && !me.emailVerified) {
    return <PendingVerification email={me.email} next={next} />;
  }

  if (token && !errorInfo && !verified) {
    const callback = safeReturnPath(params.get("callback"), "/verify-email?verified=1");
    return (
      <AuthCard title={t("verifyEmail")}>
        <form method="post" action={`${API_URL}/api/auth/verify-email/confirm`}>
          <input type="hidden" name="token" value={token} />
          <input type="hidden" name="callback" value={callback} />
          <Button className="w-full" type="submit">
            {t("confirmEmail")}
          </Button>
        </form>
      </AuthCard>
    );
  }

  if (verified) {
    return (
      <AuthCard title={t("emailVerified")} contentClassName="flex flex-col gap-2">
        <Button onClick={() => router.push(next)}>
          {next === "/timetable" ? t("continueToSchedule") : t("continueToDestination")}
        </Button>
        <Link
          href={withReturnPath("/login", rawNext)}
          className="text-muted-foreground text-sm underline underline-offset-4"
        >
          {t("differentAccount")}
        </Link>
      </AuthCard>
    );
  }

  return (
    <AuthCard
      title={t("verifyEmail")}
      description={t("verificationInstructions")}
      contentClassName="space-y-4 text-start"
      footer={
        <div className="text-muted-foreground px-6 pb-6 text-center text-sm">
          <Link
            href={withReturnPath("/login", rawNext)}
            className="text-foreground underline underline-offset-4"
          >
            {t("backToSignIn")}
          </Link>
        </div>
      }
    >
      {errorInfo && (
        <Alert variant="destructive">
          <AlertTitle>{errorInfo.title}</AlertTitle>
          <AlertDescription>{errorInfo.body}</AlertDescription>
        </Alert>
      )}
      <Form {...form}>
        <form onSubmit={form.handleSubmit(resend)} className="space-y-4">
          <FormField
            control={form.control}
            name="email"
            render={({ field }) => (
              <FormItem>
                <FormLabel>{t("email")}</FormLabel>
                <FormControl>
                  <Input type="email" autoComplete="email" {...field} />
                </FormControl>
                <FormMessage />
              </FormItem>
            )}
          />
          {error && (
            <Alert variant="destructive">
              <AlertDescription>{error}</AlertDescription>
            </Alert>
          )}
          <SubmitButton className="w-full" pending={resending} disabled={cooldown > 0}>
            {cooldown > 0 ? t("resendIn", { seconds: cooldown }) : t("resendVerificationEmail")}
          </SubmitButton>
        </form>
      </Form>
    </AuthCard>
  );
}

function PendingVerification({ email, next }: { email: string; next: string }) {
  const router = useRouter();
  const { t } = useLocale();
  const { cooldown, resend, resending } = useVerificationResend(
    email,
    `/verify-email?verified=1&next=${encodeURIComponent(next)}`,
    60,
  );
  return (
    <AuthCard
      title={t("verifyEmail")}
      description={t("verifyPendingBody", { email })}
      contentClassName="flex flex-col gap-2"
    >
      <Button
        variant="outline"
        disabled={cooldown > 0 || resending}
        loading={resending}
        onClick={() => void resend()}
      >
        {cooldown > 0 ? t("resendIn", { seconds: cooldown }) : t("resendVerificationEmail")}
      </Button>
      <Button variant="ghost" onClick={() => router.push("/event")}>
        {t("verifyLater")}
      </Button>
    </AuthCard>
  );
}

export default function VerifyEmailPage() {
  return (
    <Suspense>
      <VerifyEmailInner />
    </Suspense>
  );
}
