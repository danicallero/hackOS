"use client";

import { InfoIcon } from "@phosphor-icons/react/dist/csr/Info";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useCallback, useEffect, useRef, useState } from "react";
import { PageTitle } from "@/components/common/page-title";
import { QrCode } from "@/components/common/qr-code";
import { Spinner } from "@/components/common/spinner";
import { WalletButtons } from "@/components/common/wallet-buttons";
import { ShareCardPreview } from "@/components/onboarding/share-card-preview";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { useEmailLinkToken } from "@/hooks/use-email-link-token";
import { ApiError, api } from "@/lib/api";
import { apiErrorText } from "@/lib/api-error-text";
import { signOut } from "@/lib/auth-client";
import { useLocale } from "@/lib/i18n";
import { forPerson, hasPendingOnboarding, ONBOARDING_PATH, readOnboarding } from "@/lib/onboarding";
import { withReturnPath } from "@/lib/return-path";
import { useSessionContext } from "@/lib/session";
import { isConfirmExpiredError, useTokenAction } from "../lib";

interface ConfirmResult {
  status: string;
  already_confirmed: boolean;
  ticket_token: string | null;
  user_id: number;
  masked_email: string;
  holder_name?: string;
  wallet_token: string;
  wallet_token_expires_at: string;
}

const TOKEN_KEY = "confirmation-link-token";
const INTENT_KEY = "confirmation-link-intent";

/** Which notice to show about the session we just ended, if any. */
type SessionNotice = "none" | "other_account";

function ConfirmInner() {
  const linkToken = useEmailLinkToken(useSearchParams().get("token"));
  const [savedToken, setSavedToken] = useState<string | null>(null);
  const [confirmAfterSignIn, setConfirmAfterSignIn] = useState(false);
  useEffect(() => {
    const saved = sessionStorage.getItem(TOKEN_KEY);
    if (saved) {
      setSavedToken(saved);
      setConfirmAfterSignIn(sessionStorage.getItem(INTENT_KEY) === "true");
    }
    sessionStorage.removeItem(TOKEN_KEY);
    sessionStorage.removeItem(INTENT_KEY);
  }, []);
  const token = linkToken ?? savedToken;
  const router = useRouter();
  const { t } = useLocale();
  const { me, status: sessionStatus, refresh } = useSessionContext();
  const {
    state,
    result,
    errorMsg,
    linkInvalid,
    retry: submit,
  } = useTokenAction<ConfirmResult>({
    token,
    endpoint: "/api/applications/confirm",
    isExpired: isConfirmExpiredError,
    invalidLinkMessage: t("confirmationLinkInvalidDesc"),
    fallbackMessage: t("confirmationFailed"),
  });
  const [sessionNotice, setSessionNotice] = useState<SessionNotice>("none");
  const [sessionError, setSessionError] = useState(false);
  const [navigating, setNavigating] = useState(false);

  const endedSession = useRef(false);
  const [checkingConfirmation, setCheckingConfirmation] = useState(true);
  const [checkError, setCheckError] = useState<unknown>(null);
  const [unavailable, setUnavailable] = useState<"declined" | "expired" | null>(null);
  const [confirmableToken, setConfirmableToken] = useState<string | null>(null);
  const userId = me?.id;
  const profileLocked = me?.profileLocked ?? false;
  const dietaryLocked = me?.dietaryLocked ?? false;

  useEffect(() => {
    if (sessionStatus === "loading") return;
    if (sessionStatus !== "authenticated" || userId == null || state !== "ready" || !token) {
      setCheckingConfirmation(false);
      return;
    }
    let cancelled = false;
    setCheckingConfirmation(true);
    setCheckError(null);
    void (async () => {
      try {
        const { status } = await api.post<{
          status: "confirmed" | "declined" | "expired" | "other";
        }>("/api/applications/confirm/status", { token });
        if (status === "declined" || status === "expired") {
          if (!cancelled) setUnavailable(status);
          return;
        }
        if (status !== "confirmed") {
          if (!cancelled) setConfirmableToken(token);
          return;
        }
        const onboarding = forPerson(await readOnboarding(), { profileLocked, dietaryLocked });
        if (!cancelled) {
          const wallet = "/settings/profile?tab=wallet";
          router.replace(
            hasPendingOnboarding(onboarding) ? withReturnPath(ONBOARDING_PATH, wallet) : wallet,
          );
        }
      } catch (error) {
        if (!cancelled) setCheckError(error);
      } finally {
        if (!cancelled) setCheckingConfirmation(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [sessionStatus, userId, profileLocked, dietaryLocked, state, router, token]);

  // H15: pressing "sign in to confirm" is the deliberate act that confirms.
  useEffect(() => {
    if (!confirmAfterSignIn || !token || confirmableToken !== token) return;
    setConfirmAfterSignIn(false);
    void submit();
  }, [confirmAfterSignIn, confirmableToken, token, submit]);

  // H15 / #369: preserve the ticket holder’s own session; close a different
  // account’s session. Scoped Wallet requests always use the token’s owner.
  useEffect(() => {
    if (state !== "done" || sessionStatus !== "authenticated" || endedSession.current) return;
    if (!me || !result) return;
    endedSession.current = true;
    if (me.id === result.user_id) {
      void refresh();
      return;
    }
    void (async () => {
      try {
        const response = await signOut();
        if (response.error) throw new Error(response.error.message);
        await refresh();
        setSessionNotice("other_account");
      } catch {
        setSessionError(true);
      }
    })();
  }, [state, sessionStatus, me, result, refresh]);

  const goToApp = useCallback(async () => {
    setNavigating(true);
    try {
      if (sessionStatus === "authenticated" && me?.id === result?.user_id) {
        router.push(ONBOARDING_PATH);
        return;
      }
      if (sessionStatus === "authenticated") {
        const response = await signOut();
        if (response.error) throw new Error(response.error.message);
        await refresh();
      }
      router.push(withReturnPath("/login", ONBOARDING_PATH));
    } catch {
      setSessionError(true);
    } finally {
      setNavigating(false);
    }
  }, [sessionStatus, me, result, refresh, router]);

  if (sessionStatus === "loading" || (sessionStatus === "authenticated" && checkingConfirmation))
    return <ConfirmLoadingCard />;

  if (sessionStatus !== "authenticated") {
    return (
      <Card>
        <CardHeader>
          <CardTitle>{t("confirmPlace")}</CardTitle>
        </CardHeader>
        <CardContent>
          <Button asChild>
            <Link
              href={withReturnPath("/login", "/applications/confirm")}
              onClick={() => {
                if (!token) return;
                sessionStorage.setItem(TOKEN_KEY, token);
                sessionStorage.setItem(INTENT_KEY, "true");
              }}
            >
              {t("signInToConfirm")}
            </Link>
          </Button>
        </CardContent>
      </Card>
    );
  }

  if (checkError) {
    return (
      <Card>
        <CardHeader>
          <CardTitle>{t("confirmationFailed")}</CardTitle>
          <CardDescription role="alert">
            {apiErrorText(checkError, t, t("confirmationFailed"))}
          </CardDescription>
        </CardHeader>
        <CardContent className="flex gap-2">
          {(!(checkError instanceof ApiError) ||
            checkError.status === 429 ||
            checkError.status >= 500) && (
            <Button
              type="button"
              onClick={() => {
                if (token) sessionStorage.setItem(TOKEN_KEY, token);
                window.location.reload();
              }}
            >
              {t("retry")}
            </Button>
          )}
          <Button asChild>
            <Link href="/my-applications">{t("goToApplications")}</Link>
          </Button>
        </CardContent>
      </Card>
    );
  }

  if (unavailable) {
    return (
      <Card>
        <CardHeader>
          <CardTitle>
            {t(
              unavailable === "declined" ? "confirmationDeclinedTitle" : "confirmationExpiredTitle",
            )}
          </CardTitle>
          <CardDescription role="alert">
            {t(unavailable === "declined" ? "confirmationDeclinedDesc" : "confirmationExpiredDesc")}
          </CardDescription>
        </CardHeader>
      </Card>
    );
  }

  if (state === "ready" || state === "used") {
    return (
      <Card>
        <CardHeader>
          <CardTitle>
            {state === "used" ? t("confirmationLinkUsedTitle") : t("confirmPlace")}
          </CardTitle>
          {state === "used" && <CardDescription>{t("confirmationLinkUsedDesc")}</CardDescription>}
        </CardHeader>
        <CardContent className="flex flex-col gap-3">
          {state === "ready" && (
            <Button type="button" disabled={!token} onClick={() => void submit()}>
              {t("confirmPlace")}
            </Button>
          )}
          {!token && <p role="alert">{t("confirmationLinkInvalidDesc")}</p>}
        </CardContent>
      </Card>
    );
  }
  if (state === "loading") {
    return (
      <Card aria-busy="true">
        <CardContent className="flex flex-col items-center gap-3 py-10 text-center">
          <Spinner className="size-6" />
          <p role="status" className="text-muted-foreground text-sm">
            {t("confirmingPlace")}
          </p>
        </CardContent>
      </Card>
    );
  }

  if (state === "expired") {
    return (
      <Card>
        <CardHeader className="items-center justify-items-center text-center">
          <CardTitle>{t("confirmationExpiredTitle")}</CardTitle>
          <CardDescription role="alert">{t("confirmationExpiredDesc")}</CardDescription>
        </CardHeader>
        <CardContent className="flex flex-col gap-2 text-center">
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
          <Button asChild className="w-full sm:w-auto">
            <Link href="/my-applications">{t("goToApplications")}</Link>
          </Button>
        </CardContent>
      </Card>
    );
  }

  if (state === "error") {
    return (
      <Card>
        <CardHeader className="items-center justify-items-center text-center">
          <CardTitle>
            {linkInvalid ? t("confirmationLinkInvalidTitle") : t("confirmationFailed")}
          </CardTitle>
          <CardDescription role="alert">{errorMsg}</CardDescription>
        </CardHeader>
        <CardContent className="flex flex-col gap-2 text-center">
          <Button asChild className="w-full sm:w-auto">
            <Link href="/my-applications">{t("goToApplications")}</Link>
          </Button>
        </CardContent>
      </Card>
    );
  }

  const alreadyDone = result?.already_confirmed;
  const holderName = result?.holder_name || result?.masked_email;
  const confirmation = (
    <Card>
      <CardHeader className="gap-4">
        <PageTitle title={alreadyDone ? t("alreadyConfirmed") : t("placeConfirmed")} />
        <h1 className="type-page-title text-balance">
          {alreadyDone ? t("alreadyConfirmed") : t("placeConfirmed")}
        </h1>
        {holderName && (
          <div className="space-y-1">
            <p className="type-section-title break-words">{holderName}</p>
            {result?.holder_name && (
              <p className="text-muted-foreground text-sm">{result.masked_email}</p>
            )}
          </div>
        )}
      </CardHeader>
      <CardContent className="space-y-6">
        {sessionNotice === "other_account" && (
          <Alert>
            <InfoIcon aria-hidden="true" className="size-4" />
            <AlertTitle>{t("confirmOtherAccountTitle")}</AlertTitle>
            <AlertDescription>
              {t("confirmOtherAccountDesc", { email: result?.masked_email ?? "" })}
            </AlertDescription>
          </Alert>
        )}
        {sessionError && (
          <Alert variant="destructive">
            <AlertDescription role="alert">{t("confirmSignOutFailed")}</AlertDescription>
          </Alert>
        )}
        {result?.ticket_token && (
          <div className="grid items-center gap-8 sm:grid-cols-[minmax(0,1fr)_240px]">
            <section className="space-y-4">
              <div className="space-y-2">
                <h2 className="type-section-title text-balance">{t("walletAddTicket")}</h2>
                <p className="text-muted-foreground text-sm">{t("confirmTicketAtDoor")}</p>
              </div>
              {result.wallet_token && (
                <WalletButtons
                  purpose="ticket"
                  accessToken={result.wallet_token}
                  className="flex-col items-start"
                />
              )}
              {result.wallet_token && (
                <p className="text-muted-foreground text-xs">{t("confirmWalletLinkExpiry")}</p>
              )}
            </section>
            <QrCode
              value={result.ticket_token}
              label={t("entranceTicket")}
              variant="plain"
              showValue={false}
              className="mx-auto w-full max-w-60"
            />
          </div>
        )}
        {/* H15: confirming is the moment to start onboarding; a sample of the card they'd share is the hook. */}
        <section className="grid items-center gap-6 border-t pt-6 sm:grid-cols-[minmax(0,1fr)_minmax(0,1.2fr)]">
          <div className="space-y-3">
            <h2 className="type-section-title text-balance">{t("confirmOnboardingTitle")}</h2>
            <Button
              type="button"
              className="w-full sm:w-auto"
              disabled={navigating}
              loading={navigating}
              onClick={() => void goToApp()}
            >
              {t("onboardingStart")}
            </Button>
          </div>
          <ShareCardPreview />
        </section>
      </CardContent>
    </Card>
  );
  return confirmation;
}

export default function ConfirmSpotPage() {
  return (
    <Suspense fallback={<ConfirmLoadingCard />}>
      <ConfirmInner />
    </Suspense>
  );
}

function ConfirmLoadingCard() {
  const { t } = useLocale();
  return (
    <Card aria-busy="true">
      <CardContent className="flex flex-col items-center gap-3 py-10 text-center">
        <Spinner className="size-6" />
        <p role="status" className="text-muted-foreground text-sm">
          {t("confirmingPlace")}
        </p>
      </CardContent>
    </Card>
  );
}
