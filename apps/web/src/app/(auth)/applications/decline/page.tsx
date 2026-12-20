"use client";

// Public spot-decline landing page (H15). The acceptance email links here with
// #token=… so a link scanner's GET cannot release a place. The visitor must
// press the button; the bearer token is sent in the POST body.

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { Suspense } from "react";
import { AuthCard, AuthLoading } from "@/components/auth/auth-card";
import { Button } from "@/components/ui/button";
import { useEmailLinkToken } from "@/hooks/use-email-link-token";
import { useLocale } from "@/lib/i18n";
import { isDeclineExpiredError, useTokenAction } from "../lib";

interface DeclineResult {
  status: string;
  already_declined: boolean;
}

function DeclineInner() {
  const token = useEmailLinkToken(useSearchParams().get("token"));
  const { t } = useLocale();
  const {
    state,
    result,
    errorMsg,
    linkInvalid,
    retry: submit,
  } = useTokenAction<DeclineResult>({
    token,
    endpoint: "/api/applications/decline",
    isExpired: isDeclineExpiredError,
    invalidLinkMessage: t("confirmationLinkInvalidDesc"),
    fallbackMessage: t("declineFailed"),
  });

  if (state === "ready" || state === "used") {
    return (
      <AuthCard
        title={state === "used" ? t("confirmationLinkUsedTitle") : t("releaseYourPlace")}
        description={state === "used" ? t("confirmationLinkUsedDesc") : t("releaseEmailPlaceDesc")}
        contentClassName="flex flex-col gap-3"
      >
        {state === "ready" && (
          <div className="grid gap-2 sm:grid-cols-2">
            <Button asChild variant="outline">
              <Link href="/my-applications">{t("keepMyPlace")}</Link>
            </Button>
            <Button
              type="button"
              variant="destructive"
              disabled={!token}
              onClick={() => void submit()}
            >
              {t("yesReleaseMyPlace")}
            </Button>
          </div>
        )}
        {!token && <p role="alert">{t("confirmationLinkInvalidDesc")}</p>}
      </AuthCard>
    );
  }

  if (state === "loading") {
    return <DeclineLoadingCard />;
  }

  if (state === "expired") {
    return (
      <AuthCard
        title={t("confirmationExpiredTitle")}
        description={<span role="alert">{t("confirmationExpiredDesc")}</span>}
        contentClassName="flex flex-col gap-2"
      >
        <Button asChild className="w-full">
          <Link href="/my-applications">{t("goToApplications")}</Link>
        </Button>
      </AuthCard>
    );
  }

  if (state === "error") {
    return (
      <AuthCard
        title={linkInvalid ? t("confirmationLinkInvalidTitle") : t("declineFailed")}
        description={<span role="alert">{errorMsg}</span>}
        contentClassName="flex flex-col gap-2"
      >
        {!linkInvalid && (
          <Button type="button" variant="outline" className="w-full" onClick={() => void submit()}>
            {t("retry")}
          </Button>
        )}
        <Button asChild variant="outline" className="w-full">
          <Link href="/my-applications">{t("goToApplications")}</Link>
        </Button>
      </AuthCard>
    );
  }

  const alreadyDone = result?.already_declined;
  return (
    <AuthCard
      title={alreadyDone ? t("alreadyReleased") : t("placeReleased")}
      description={t("placeReleasedDesc")}
      contentClassName="flex flex-col gap-2"
    >
      <Button asChild variant="outline" className="w-full">
        <Link href="/my-applications">{t("viewApplications")}</Link>
      </Button>
    </AuthCard>
  );
}

export default function DeclineSpotPage() {
  return (
    <Suspense fallback={<DeclineLoadingCard />}>
      <DeclineInner />
    </Suspense>
  );
}

function DeclineLoadingCard() {
  const { t } = useLocale();
  return <AuthLoading label={t("releasingPlace")} />;
}
