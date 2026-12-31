"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useEffect, useMemo, useState } from "react";
import { z } from "zod";
import { AuthCard, AuthLoading } from "@/components/auth/auth-card";
import { ContextualError } from "@/components/common/contextual-error";
import { SubmitButton } from "@/components/common/submit-button";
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
import { LinkButton } from "@/components/ui/link-button";
import { useAppForm } from "@/hooks/use-app-form";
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

  const form = useAppForm<Values>({
    resolver: zodResolver(schema),
    defaultValues: { email: params.get("email") ?? "" },
  });
  // #188
  const { cooldown, error, resend, resending } = useVerificationResend(
    form.watch("email"),
    rawNext ? `/verify-email?verified=1&next=${encodeURIComponent(next)}` : undefined,
  );

  // autoSignInAfterVerification created a session that the app has not read yet.
  const [sessionRead, setSessionRead] = useState(false);
  useEffect(() => {
    if (verified) void refresh().finally(() => setSessionRead(true));
  }, [verified, refresh]);
  const goesOn = Boolean((pendingCard || (verified && sessionRead)) && me?.emailVerified);
  useEffect(() => {
    if (goesOn) router.replace(next);
  }, [goesOn, router, next]);

  if (pendingCard && me && !me.emailVerified) {
    return <PendingVerification email={me.email} next={next} />;
  }

  if (token && !errorInfo && !verified) {
    const callback = safeReturnPath(params.get("callback"), "/verify-email?verified=1");
    return (
      <AuthCard title={t("verifyEmail")}>
        <form noValidate method="post" action={`${API_URL}/api/auth/verify-email/confirm`}>
          <input type="hidden" name="token" value={token} />
          <input type="hidden" name="callback" value={callback} />
          <Button className="w-full" type="submit">
            {t("confirmEmail")}
          </Button>
        </form>
      </AuthCard>
    );
  }

  if (verified && (!sessionRead || goesOn)) return <AuthLoading />;

  if (verified) {
    return (
      <AuthCard title={t("emailVerified")} contentClassName="flex flex-col gap-2">
        <LinkButton href={next}>
          {next === "/timetable" ? t("schedule") : t("continueToDestination")}
        </LinkButton>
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
      {errorInfo && <ContextualError title={errorInfo.title} message={errorInfo.body} />}
      <Form {...form}>
        <form noValidate onSubmit={form.handleSubmit(resend)} className="space-y-4">
          <FormField
            control={form.control}
            name="email"
            render={({ field }) => (
              <FormItem>
                <FormLabel required>{t("email")}</FormLabel>
                <FormControl>
                  <Input type="email" autoComplete="email" {...field} />
                </FormControl>
                <FormMessage />
              </FormItem>
            )}
          />
          {error && <ContextualError message={error} />}
          <SubmitButton className="w-full" pending={resending} disabled={cooldown > 0}>
            {cooldown > 0 ? t("resendIn", { seconds: cooldown }) : t("resendVerificationEmail")}
          </SubmitButton>
        </form>
      </Form>
    </AuthCard>
  );
}

function PendingVerification({ email, next }: { email: string; next: string }) {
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
      <LinkButton variant="ghost" href="/event">
        {t("verifyLater")}
      </LinkButton>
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
