"use client";

import type { OnboardingStep } from "@hackos/shared/onboarding";
import { CalendarCheckIcon } from "@phosphor-icons/react/dist/csr/CalendarCheck";
import { ForkKnifeIcon } from "@phosphor-icons/react/dist/csr/ForkKnife";
import { ShareNetworkIcon } from "@phosphor-icons/react/dist/csr/ShareNetwork";
import { UsersIcon } from "@phosphor-icons/react/dist/csr/Users";
import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useCallback, useEffect, useRef, useState } from "react";
import { AuthCard, AuthLoading } from "@/components/auth/auth-card";
import { ContextualError } from "@/components/common/contextual-error";
import { QrCode } from "@/components/common/qr-code";
import { WalletButtons } from "@/components/common/wallet-buttons";
import { ShareCardPreview } from "@/components/onboarding/share-card-preview";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { LinkButton } from "@/components/ui/link-button";
import { useEmailLinkToken } from "@/hooks/use-email-link-token";
import { api } from "@/lib/api";
import { apiErrorText } from "@/lib/api-error-text";
import { signOut } from "@/lib/auth-client";
import { type MessageKey, useLocale } from "@/lib/i18n";
import {
  forPerson,
  hasPendingOnboarding,
  ONBOARDING_PATH,
  type OnboardingState,
  offersShare,
  openSteps,
  readOnboarding,
} from "@/lib/onboarding";
import { withReturnPath } from "@/lib/return-path";
import { useSessionContext } from "@/lib/session";
import { isConfirmExpiredError, useTokenAction } from "../lib";
import { ExpiredLinkCard, FailedLinkCard } from "../link-problem-cards";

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

/** H15: what the person gets from each step, in the order that matters to them. */
const REASONS: { step: OnboardingStep; text: MessageKey; icon: typeof UsersIcon }[] = [
  { step: "networking", text: "confirmReasonProfile", icon: UsersIcon },
  { step: "dietary", text: "confirmReasonFood", icon: ForkKnifeIcon },
  { step: "rsvp", text: "confirmReasonActivities", icon: CalendarCheckIcon },
  { step: "share", text: "confirmReasonShare", icon: ShareNetworkIcon },
];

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
    error,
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
  const [journey, setJourney] = useState<OnboardingState | "loading" | null>("loading");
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

  // H15 / #369: keep the ticket holder's own session and close any other account's.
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
        if (response.error) throw new Error();
        await refresh();
        setSessionNotice("other_account");
      } catch {
        setSessionError(true);
      }
    })();
  }, [state, sessionStatus, me, result, refresh]);

  // H15: another account's steps would not be the holder's, so then nothing is read.
  const holderId = state === "done" ? result?.user_id : undefined;
  useEffect(() => {
    if (holderId === undefined) return;
    if (userId !== holderId) {
      setJourney(null);
      return;
    }
    const controller = new AbortController();
    readOnboarding(controller.signal)
      .then((read) => {
        if (!controller.signal.aborted)
          setJourney(forPerson(read, { profileLocked, dietaryLocked }));
      })
      .catch((cause) => {
        if (controller.signal.aborted) return;
        console.warn("[confirm] onboarding not read", cause);
        setJourney(null);
      });
    return () => controller.abort();
  }, [holderId, userId, profileLocked, dietaryLocked]);

  const goToApp = useCallback(async () => {
    setNavigating(true);
    try {
      if (sessionStatus === "authenticated" && me?.id === result?.user_id) {
        router.push(ONBOARDING_PATH);
        return;
      }
      if (sessionStatus === "authenticated") {
        const response = await signOut();
        if (response.error) throw new Error();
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
      <AuthCard title={t("confirmPlace")}>
        <LinkButton
          className="w-full"
          href={withReturnPath("/login", "/applications/confirm")}
          onClick={() => {
            if (!token) return;
            sessionStorage.setItem(TOKEN_KEY, token);
            sessionStorage.setItem(INTENT_KEY, "true");
          }}
        >
          {t("signInToConfirm")}
        </LinkButton>
      </AuthCard>
    );
  }

  if (checkError) {
    return (
      <AuthCard title={t("confirmationFailed")} contentClassName="flex flex-col gap-3">
        <ContextualError
          message={apiErrorText(checkError, t, t("confirmationFailed"))}
          error={checkError}
          onRetry={() => {
            if (token) sessionStorage.setItem(TOKEN_KEY, token);
            window.location.reload();
          }}
          retrying={false}
        />
        <LinkButton href="/my-applications">{t("myApplications")}</LinkButton>
      </AuthCard>
    );
  }

  if (unavailable) {
    return (
      <AuthCard
        title={t(
          unavailable === "declined" ? "confirmationDeclinedTitle" : "confirmationExpiredTitle",
        )}
      >
        <ContextualError
          message={t(
            unavailable === "declined" ? "confirmationDeclinedDesc" : "confirmationExpiredDesc",
          )}
        />
        <LinkButton variant="outline" className="w-full" href="/my-applications">
          {t("myApplications")}
        </LinkButton>
      </AuthCard>
    );
  }

  if (state === "ready" || state === "used") {
    return (
      <AuthCard
        title={state === "used" ? t("confirmationLinkUsedTitle") : t("confirmPlace")}
        description={state === "used" && t("confirmationLinkUsedDesc")}
        contentClassName="flex flex-col gap-3"
      >
        {state === "ready" && token && (
          <Button type="button" onClick={() => void submit()}>
            {t("confirmPlace")}
          </Button>
        )}
        {!token && (
          <>
            <ContextualError message={t("confirmationLinkInvalidDesc")} />
            <LinkButton variant="outline" className="w-full" href="/my-applications">
              {t("myApplications")}
            </LinkButton>
          </>
        )}
      </AuthCard>
    );
  }
  if (state === "loading") {
    return <ConfirmLoadingCard />;
  }

  if (state === "expired") return <ExpiredLinkCard />;

  if (state === "error") {
    return (
      <FailedLinkCard
        title={linkInvalid ? t("confirmationLinkInvalidTitle") : t("confirmationFailed")}
        message={errorMsg}
        error={error}
        onRetry={linkInvalid ? undefined : () => submit()}
      />
    );
  }

  if (journey === "loading") return <ConfirmLoadingCard />;

  const alreadyDone = result?.already_confirmed;
  const open = new Set(openSteps(journey).map(({ step }) => step));
  const share = journey === null || offersShare(journey);
  const reasons = REASONS.filter(({ step }) =>
    step === "share" ? journey !== null && share : open.has(step),
  );
  const journeyLeft = journey === null || open.size > 0;
  const holderName = result?.holder_name || result?.masked_email;
  const confirmation = (
    <AuthCard
      wide
      title={alreadyDone ? t("alreadyConfirmed") : t("placeConfirmed")}
      header={
        holderName && (
          <div className="space-y-1">
            <p className="type-section-title break-words">{holderName}</p>
            {result?.holder_name && (
              <p className="text-muted-foreground text-sm">{result.masked_email}</p>
            )}
          </div>
        )
      }
      contentClassName="space-y-(--space-within-section)"
    >
      {sessionNotice === "other_account" && (
        <Alert title={t("confirmOtherAccountTitle")}>
          {t("confirmOtherAccountDesc", { email: result?.masked_email ?? "" })}
        </Alert>
      )}
      {sessionError && <ContextualError message={t("confirmSignOutFailed")} />}
      {journeyLeft && (
        <section className="grid items-center gap-(--space-within-section) border-b pb-6 sm:grid-cols-[minmax(0,1.2fr)_minmax(0,1fr)]">
          <div className="space-y-4">
            <h2 className="type-section-title text-balance">{t("onboardingIntroTitle")}</h2>
            {reasons.length > 0 && (
              <ul className="space-y-2 text-sm">
                {reasons.map(({ step, text, icon: ReasonIcon }) => (
                  <li key={step} className="flex gap-3">
                    <ReasonIcon aria-hidden="true" className="size-5 shrink-0" />
                    <span className="text-pretty">{t(text)}</span>
                  </li>
                ))}
              </ul>
            )}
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
          {share && <ShareCardPreview />}
        </section>
      )}
      {result?.ticket_token && (
        <div className="grid items-center gap-(--space-within-section) sm:grid-cols-[minmax(0,1fr)_240px]">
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
            {result.wallet_token && <p className="type-meta">{t("confirmWalletLinkExpiry")}</p>}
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
    </AuthCard>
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
  return <AuthLoading label={t("confirmingPlace")} />;
}
