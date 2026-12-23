"use client";

// H51, #1420: works signed out. Link scanners open every URL in an email, so only the button
// unsubscribes.

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { AuthCard, AuthLoading } from "@/components/auth/auth-card";
import { ContextualError } from "@/components/common/contextual-error";
import { Button } from "@/components/ui/button";
import { FieldError } from "@/components/ui/field-error";
import { useEmailLinkToken } from "@/hooks/use-email-link-token";
import { ApiError, api } from "@/lib/api";
import { apiErrorText } from "@/lib/api-error-text";
import { useLocale } from "@/lib/i18n";

type Step = "confirm" | "stopped" | "undone" | "undo_closed";

function SettingsLink() {
  const { t } = useLocale();
  return (
    <Button asChild variant="outline" className="w-full">
      <Link href="/inbox/preferences">{t("notificationSettings")}</Link>
    </Button>
  );
}

export default function UnsubscribePage() {
  const { t } = useLocale();
  const token = useEmailLinkToken(null);
  const [step, setStep] = useState<Step>("confirm");
  const [pending, setPending] = useState(false);
  const [failure, setFailure] = useState<unknown>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  // The server cannot see the fragment, so the token is read after mount.
  const [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []);
  useEffect(() => {
    if (step !== "confirm") heading.current?.focus();
  }, [step]);

  async function send(path: string, next: (subscribed: boolean) => Step) {
    setPending(true);
    setFailure(null);
    try {
      const { subscribed } = await api.post<{ subscribed: boolean }>(path, { token });
      setStep(next(subscribed));
    } catch (err) {
      setFailure(err);
    } finally {
      setPending(false);
    }
  }

  if (!mounted) return <AuthLoading />;

  if (!token || (failure instanceof ApiError && failure.status === 404)) {
    return (
      <AuthCard title={t("unsubscribeLinkProblemTitle")} contentClassName="flex flex-col gap-3">
        <ContextualError message={t("apiError_unsubscribe_link_invalid")} />
        <SettingsLink />
      </AuthCard>
    );
  }

  if (step === "confirm") {
    return (
      <AuthCard
        title={t("unsubscribeTitle")}
        description={t("unsubscribeDesc")}
        contentClassName="flex flex-col gap-3"
      >
        {failure ? (
          <FieldError>{apiErrorText(failure, t, t("unsubscribeFailed"))}</FieldError>
        ) : null}
        <Button
          className="w-full"
          loading={pending}
          disabled={pending}
          onClick={() => void send("/api/unsubscribe", () => "stopped")}
        >
          {t("unsubscribeAction")}
        </Button>
      </AuthCard>
    );
  }

  const undone = step === "undone";
  return (
    <AuthCard
      headingRef={heading}
      title={undone ? t("resubscribedTitle") : t("unsubscribedTitle")}
      description={undone ? undefined : t("unsubscribeDesc")}
      contentClassName="flex flex-col gap-3"
    >
      {failure ? (
        <FieldError>{apiErrorText(failure, t, t("unsubscribeUndoFailed"))}</FieldError>
      ) : null}
      {step === "undo_closed" ? <ContextualError message={t("unsubscribeUndoClosed")} /> : null}
      {step === "stopped" ? (
        <Button
          variant="outline"
          className="w-full"
          loading={pending}
          disabled={pending}
          onClick={() =>
            void send("/api/unsubscribe/undo", (subscribed) =>
              subscribed ? "undone" : "undo_closed",
            )
          }
        >
          {t("undo")}
        </Button>
      ) : (
        <SettingsLink />
      )}
    </AuthCard>
  );
}
