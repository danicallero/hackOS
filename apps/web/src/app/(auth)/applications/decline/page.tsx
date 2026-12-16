"use client";

// Public spot-decline landing page (H15). The acceptance email links here with
// #token=… so a link scanner's GET cannot release a place. The visitor must
// press the button; the bearer token is sent in the POST body.

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { Suspense } from "react";
import { AuthCard } from "@/components/auth/auth-card";
import { Spinner } from "@/components/common/spinner";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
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
          <Button
            type="button"
            variant="destructive"
            disabled={!token}
            onClick={() => void submit()}
          >
            {t("yesReleaseMyPlace")}
          </Button>
        )}
        {!token && <p role="alert">{t("confirmationLinkInvalidDesc")}</p>}
      </AuthCard>
    );
  }

  if (state === "loading") {
    return (
      <Card aria-busy="true">
        <CardContent className="flex flex-col items-center gap-3 py-10 text-center">
          <Spinner className="size-6" />
          <p role="status" className="text-muted-foreground text-sm">
            {t("releasingPlace")}
          </p>
        </CardContent>
      </Card>
    );
  }

  if (state === "expired") {
    return (
      <AuthCard
        title={t("confirmationExpiredTitle")}
        description={<span role="alert">{t("confirmationExpiredDesc")}</span>}
        centered
        contentClassName="flex flex-col gap-2"
      >
        <Button asChild className="w-full sm:w-auto">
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
        centered
        contentClassName="flex flex-col gap-2"
      >
        {!linkInvalid && (
          <Button
            type="button"
            variant="outline"
            className="w-full sm:w-auto"
            onClick={() => void submit()}
          >
            {t("retry")}
          </Button>
        )}
        <Button asChild variant="outline" className="w-full sm:w-auto">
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
      centered
      contentClassName="flex flex-col gap-2"
    >
      <Button asChild variant="outline" className="w-full sm:w-auto">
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
  return (
    <Card aria-busy="true">
      <CardContent className="flex flex-col items-center gap-3 py-10 text-center">
        <Spinner className="size-6" />
        <p role="status" className="text-muted-foreground text-sm">
          {t("releasingPlace")}
        </p>
      </CardContent>
    </Card>
  );
}
