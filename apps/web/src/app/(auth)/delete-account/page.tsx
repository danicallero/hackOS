"use client";

// "I didn't create this account" landing page (H1, H54). Every verification
// reminder email links here with ?token=…. The token only identifies the
// account; deleting it still needs its current password, and no emailed PIN
// (the address is unverified). Loading the page is read-only so link scanners
// cannot delete anything.

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { Suspense, useEffect, useState } from "react";
import { AuthCard, AuthLoading } from "@/components/auth/auth-card";
import { ContextualError } from "@/components/common/contextual-error";
import { FieldError } from "@/components/common/form-rows";
import { SubmitButton } from "@/components/common/submit-button";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { ApiError, api } from "@/lib/api";
import { apiErrorReason } from "@/lib/api-error-reason";
import { apiErrorText } from "@/lib/api-error-text";
import { useLocale } from "@/lib/i18n";

type Phase =
  | { kind: "loading" }
  | { kind: "ready"; email: string; passwordRequired: boolean }
  | { kind: "invalid" }
  | { kind: "verified" }
  | { kind: "deleted" }
  | { kind: "error"; message: string };

function DeleteAccountInner() {
  const token = useSearchParams().get("token");
  const { t } = useLocale();
  const [phase, setPhase] = useState<Phase>({ kind: "loading" });
  const [password, setPassword] = useState("");
  const [passwordError, setPasswordError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  useEffect(() => {
    if (!token) {
      setPhase({ kind: "invalid" });
      return;
    }
    let cancelled = false;
    api
      .get<{ email: string; passwordRequired: boolean }>(
        `/api/unverified-account-removal?token=${encodeURIComponent(token)}`,
      )
      .then(({ email, passwordRequired }) => {
        if (!cancelled) setPhase({ kind: "ready", email, passwordRequired });
      })
      .catch((err) => {
        if (cancelled) return;
        const reason = apiErrorReason(err);
        if (reason === "account_already_verified") setPhase({ kind: "verified" });
        else if (reason === "removal_link_invalid") setPhase({ kind: "invalid" });
        else setPhase({ kind: "error", message: apiErrorText(err, t, t("couldNotRemoveAccount")) });
      });
    return () => {
      cancelled = true;
    };
  }, [token, t]);

  async function onSubmit(event: React.FormEvent) {
    event.preventDefault();
    if (!token || phase.kind !== "ready") return;
    if (phase.passwordRequired && !password) {
      setPasswordError(t("accountRemovalPasswordRequired"));
      return;
    }
    setPending(true);
    try {
      await api.post("/api/unverified-account-removal", {
        token,
        ...(phase.passwordRequired ? { password } : {}),
      });
      setPhase({ kind: "deleted" });
    } catch (err) {
      const reason = apiErrorReason(err);
      if (reason === "removal_reauthentication_invalid") {
        setPasswordError(t("accountRemovalPasswordInvalid"));
      } else if (reason === "account_already_verified") {
        setPhase({ kind: "verified" });
      } else if (reason === "removal_link_invalid") {
        setPhase({ kind: "invalid" });
      } else {
        setPasswordError(apiErrorText(err, t, t("couldNotRemoveAccount")));
      }
      if (!(err instanceof ApiError)) console.error("[auth:unverified-removal] failed", err);
    } finally {
      setPending(false);
    }
  }

  if (phase.kind === "loading") {
    return <AuthLoading />;
  }

  if (phase.kind === "deleted") {
    return <AuthCard title={t("accountDeleted")} />;
  }

  if (phase.kind !== "ready") {
    return (
      <AuthCard
        title={
          phase.kind === "verified" ? t("removalLinkVerifiedTitle") : t("removalLinkInvalidTitle")
        }
        description={
          phase.kind === "error"
            ? undefined
            : phase.kind === "verified"
              ? t("removalLinkVerifiedDesc")
              : t("removalLinkInvalidDesc")
        }
        contentClassName="flex flex-col gap-3"
      >
        {phase.kind === "error" && <ContextualError message={phase.message} />}
        <Button asChild variant="outline" className="w-full">
          <Link href="/login">{t("backToSignIn")}</Link>
        </Button>
      </AuthCard>
    );
  }

  return (
    <AuthCard
      title={t("deleteUnverifiedAccountTitle")}
      description={t("deleteUnverifiedAccountBody", { email: phase.email })}
      contentClassName="text-start"
      footer={
        <div className="text-muted-foreground px-6 pb-6 text-center text-sm">
          <Link
            href={`/verify-email?email=${encodeURIComponent(phase.email)}`}
            className="text-foreground underline underline-offset-4"
          >
            {t("verifyEmailInstead")}
          </Link>
        </div>
      }
    >
      <form onSubmit={onSubmit} className="space-y-4" noValidate>
        {phase.passwordRequired ? (
          <div className="space-y-2">
            <Label htmlFor="unverified-removal-password">{t("accountRemovalPasswordLabel")}</Label>
            <Input
              id="unverified-removal-password"
              type="password"
              autoComplete="current-password"
              autoFocus
              maxLength={128}
              value={password}
              aria-invalid={passwordError ? true : undefined}
              aria-describedby={passwordError ? "unverified-removal-password-error" : undefined}
              onChange={(event) => {
                setPassword(event.target.value);
                setPasswordError(null);
              }}
            />
            {passwordError ? (
              <FieldError id="unverified-removal-password-error" className="pb-0">
                {passwordError}
              </FieldError>
            ) : null}
          </div>
        ) : null}
        <SubmitButton variant="destructive" className="w-full" pending={pending}>
          {t("deleteAccount")}
        </SubmitButton>
      </form>
    </AuthCard>
  );
}

export default function DeleteAccountPage() {
  return (
    <Suspense>
      <DeleteAccountInner />
    </Suspense>
  );
}
