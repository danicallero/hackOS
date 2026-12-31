"use client";

import { CAPABILITIES } from "@hackos/shared/capabilities";
import type { OnboardingAction, ResolvedOnboardingStep } from "@hackos/shared/onboarding";
import { DownloadSimpleIcon } from "@phosphor-icons/react/dist/csr/DownloadSimple";
import Link from "next/link";
import {
  createContext,
  type MutableRefObject,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
} from "react";
import { Confetti } from "@/components/common/confetti";
import { ContextualError } from "@/components/common/contextual-error";
import { LoadFailure } from "@/components/common/load-failure";
import { QrCode } from "@/components/common/qr-code";
import { WalletButtons } from "@/components/common/wallet-buttons";
import { useCompanyPending } from "@/components/company/company-data";
import { PendingRows } from "@/components/company/company-pending";
import { JourneyDock } from "@/components/journey/journey-dock";
import { JourneyCard } from "@/components/journey/journey-stage";
import {
  emailChoiceItems,
  initialEmailChoices,
  NotificationChoices,
} from "@/components/onboarding/notification-choices";
import { useShareEvent } from "@/components/onboarding/share-card-preview";
import { SocialSharing } from "@/components/onboarding/social-sharing";
import { PersonalDetails } from "@/components/profile/personal-details";
import { ProfilePhoto } from "@/components/profile/profile-photo";
import { Button } from "@/components/ui/button";
import { LinkButton } from "@/components/ui/link-button";
import { NewTabNote } from "@/components/ui/new-tab-note";
import { Spinner } from "@/components/ui/spinner";
import { useServerResource } from "@/hooks/use-server-resource";
import { apiErrorText } from "@/lib/api-error-text";
import { nextPending } from "@/lib/company-pending";
import { type MessageKey, useLocale } from "@/lib/i18n";
import { logisticsApi } from "@/lib/logistics";
import { notificationsApi, type PreferencesResponse } from "@/lib/notifications";
import {
  companyHome,
  type JourneyStepId,
  joinsAsSponsor,
  type OnboardingState,
  readOnboarding,
  stillOpen,
} from "@/lib/onboarding";
import { useCan, useSessionContext } from "@/lib/session";
import { cn } from "@/lib/utils";

export interface StepProps {
  allowed: readonly OnboardingAction[];
  /** The stored answer: a finished step reopens as an edit, not as the first-time question. */
  status: ResolvedOnboardingStep["status"];
  pending: boolean;
  /** `mentoring` answers the support profile apart, where both are asked together. */
  decide: (action: OnboardingAction, leaveFor?: string, mentoring?: OnboardingAction) => void;
}

/**
 * `draft` saves without answering the step, for the guided ones where only the last button is
 * consent.
 */
export interface LeaveHandle {
  dirty: boolean;
  submit?: () => void;
  draft?: () => Promise<boolean>;
}
export const LeaveContext = createContext<MutableRefObject<LeaveHandle | null> | null>(null);

export function useLeaveHandle(handle: LeaveHandle) {
  const ref = useContext(LeaveContext);
  const { dirty, submit, draft } = handle;
  useEffect(() => {
    if (!ref) return;
    ref.current = { dirty, submit, draft };
    return () => {
      ref.current = null;
    };
  }, [ref, dirty, submit, draft]);
}

export const STEP_TITLES: Record<JourneyStepId, MessageKey> = {
  welcome: "onboardingStepWelcome",
  profile: "onboardingStepProfile",
  dietary: "onboardingStepDietary",
  both: "onboardingStepBoth",
  networking: "onboardingStepNetworking",
  mentor_profile: "onboardingStepMentor",
  rsvp: "onboardingStepRsvp",
  notifications: "onboardingStepNotifications",
  share: "onboardingStepShare",
  completion: "onboardingStepCompletion",
};

export const STEP_DESCRIPTIONS: Partial<Record<JourneyStepId, MessageKey>> = {
  profile: "onboardingDescProfile",
  share: "onboardingDescShare",
};

/** Why the event asks, at the top of the step; the guided ones say it on each page. */
export const STEP_LEADS: Partial<Record<JourneyStepId, MessageKey>> = {
  dietary: "onboardingLeadDietary",
  rsvp: "onboardingLeadRsvp",
};

export function ChangeLaterNote({
  tab,
  label = "onboardingEditLater",
}: {
  tab: string;
  label?: MessageKey;
}) {
  const { t } = useLocale();
  return (
    <p className="text-muted-foreground text-sm text-pretty">
      {t(label)}{" "}
      <Link className="underline underline-offset-4" href={`/settings/profile?tab=${tab}`}>
        {t("myProfile")}
      </Link>
    </p>
  );
}

/** Submits the step's own form, so leaving with edits validates and saves them. */
export function useFormSubmit(dirty: boolean) {
  const root = useRef<HTMLDivElement>(null);
  const submit = useCallback(() => root.current?.querySelector("form")?.requestSubmit(), []);
  useLeaveHandle({ dirty, submit });
  return root;
}

export function ProfileStep(props: StepProps) {
  const { t } = useLocale();
  const [dirty, setDirty] = useState(false);
  const root = useFormSubmit(dirty);
  return (
    <JourneyCard ref={root}>
      <PersonalDetails
        part="identity"
        onDirtyChange={setDirty}
        onSaved={() => props.decide("complete")}
        submitLabel={t("onboardingContinue")}
      />
    </JourneyCard>
  );
}

export function NotificationsStep(props: StepProps) {
  const { t } = useLocale();
  const { refresh } = useSessionContext();
  const [prefs, setPrefs] = useState<PreferencesResponse | null>(null);
  const [email, setEmail] = useState<Record<string, boolean>>({});
  const [busy, setBusy] = useState(false);
  const [loadError, setLoadError] = useState<unknown>(null);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      const loaded = await notificationsApi.getPreferences();
      setPrefs(loaded);
      setEmail(initialEmailChoices(loaded));
      setLoadError(null);
    } catch (cause) {
      setLoadError(cause);
    }
  }, []);
  useEffect(() => {
    void load();
  }, [load]);

  // The defaults are a complete answer, so Continue works before the choices load.
  async function save() {
    setBusy(true);
    setError(null);
    try {
      await notificationsApi.completeOnboarding(prefs ? emailChoiceItems(prefs, email) : []);
      await refresh();
      props.decide("complete");
    } catch (cause) {
      setError(apiErrorText(cause, t, t("couldNotSavePreference")));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-4">
      {prefs ? (
        <JourneyCard>
          <NotificationChoices
            prefs={prefs}
            email={email}
            onChange={setEmail}
            pending={busy}
            error={error}
          />
        </JourneyCard>
      ) : error ? (
        <ContextualError message={error} />
      ) : loadError ? (
        <LoadFailure title={t("couldNotLoadPreferences")} error={loadError} onRetry={load} />
      ) : (
        <Spinner className="size-5" label={t("loading")} />
      )}
      <div className="text-muted-foreground space-y-2 text-sm text-pretty">
        <p>{t("onboardingNotificationsAppNote")}</p>
        <StoreLinks />
      </div>
      <ChangeLaterNote tab="preferences" />
      <JourneyDock
        pending={busy}
        primary={{ label: t("onboardingContinue"), onClick: () => void save() }}
      />
    </div>
  );
}

export function ShareCard({
  onContinue,
  hideTitle = false,
  guided = false,
}: {
  onContinue?: () => void;
  hideTitle?: boolean;
  guided?: boolean;
}) {
  const { me } = useSessionContext();
  const event = useShareEvent();
  const roleLabel = useShareRoleLabel();
  const { t } = useLocale();
  if (!me || !event) return <Spinner className="size-5" label={t("loading")} />;
  return (
    <div className="space-y-4">
      <SocialSharing
        hideTitle={hideTitle}
        photoAction={<ProfilePhoto />}
        postNote={
          guided ? <ChangeLaterNote tab="wallet" label="onboardingShareFindIt" /> : undefined
        }
        guided={guided}
        event={event}
        attendee={{
          userId: me.id,
          displayName: [me.name, me.surname].filter(Boolean).join(" "),
          roleLabel: roleLabel ?? undefined,
          photoUrl: me.image,
        }}
        onContinue={onContinue}
      />
    </div>
  );
}

/** H8: the role the Wallet pass shows, with the company in the place of Sponsor. */
function useShareRoleLabel(): string | null {
  const { me } = useSessionContext();
  const journey = useServerResource(["me", "onboarding"], (signal) => readOnboarding(signal));
  const companies = journey.data?.companies ?? [];
  if (joinsAsSponsor(me) && companies.length === 1) return companies[0].name;
  return me?.visibleRoleName ?? null;
}

export function ShareStep({ decide }: StepProps) {
  return <ShareCard hideTitle guided onContinue={() => decide("complete")} />;
}

export const APP_STORE_LINKS = {
  android: "https://play.google.com/store/apps/details?id=com.hackudc.os",
  ios: "https://apps.apple.com/es/app/hackudc-os/id6790912214",
  apk: "https://github.com/danicallero/hackOS/releases/download/android-apk/hackos.apk",
} as const;

/** Official store badges; neither store ships a Galician one, so `gl` uses Spanish. */
export function StoreLinks({ className }: { className?: string }) {
  const { t, language } = useLocale();
  const artwork = language === "es" || language === "gl" ? "es" : "en";
  const stores = [
    { href: APP_STORE_LINKS.ios, name: "App Store", src: `app-store-${artwork}.svg` },
    { href: APP_STORE_LINKS.android, name: "Google Play", src: `google-play-${artwork}.png` },
  ];
  return (
    <div className={cn("flex flex-wrap items-center gap-3", className)}>
      {stores.map((store) => (
        <a
          key={store.name}
          href={store.href}
          target="_blank"
          rel="noopener noreferrer"
          className="button-interaction inline-flex rounded-control"
        >
          {/* biome-ignore lint/performance/noImgElement: official store badge, must not be re-processed by next/image */}
          <img src={`/store-badges/${store.src}`} alt={store.name} className="h-10 w-auto" />
          <NewTabNote />
        </a>
      ))}
      <LinkButton variant="link" href={APP_STORE_LINKS.apk}>
        <DownloadSimpleIcon aria-hidden="true" />
        {t("onboardingDownloadApk")}
      </LinkButton>
    </div>
  );
}

export function GetTheApp() {
  const { t } = useLocale();
  return (
    <section aria-labelledby="onboarding-app" className="flex flex-col gap-4 p-6">
      <div className="space-y-1">
        <h2 id="onboarding-app" className="type-section-title">
          {t("onboardingGetApp")}
        </h2>
        <p className="text-muted-foreground text-sm text-pretty">{t("onboardingGetAppBody")}</p>
      </div>
      <StoreLinks />
    </section>
  );
}

export function CompletionStep({
  state,
  onOpenStep,
  decide,
  pending,
}: StepProps & { state: OnboardingState; onOpenStep: (step: JourneyStepId) => void }) {
  const { t } = useLocale();
  const { me, isPureApplicant } = useSessionContext();
  const ticket = useServerResource(["me-ticket"], () => logisticsApi.myTicket());
  const showPass = me?.hasEventAccess && !isPureApplicant && Boolean(ticket.data?.ticketToken);
  // A representative's own work (challenge, talk, merch) is on their company's page (H73).
  const company = companyHome(me, state.companies);
  const open = stillOpen(state);
  const share = state.steps.some((step) => step.step === "share");
  return (
    <div className="space-y-(--space-within-section)">
      {open.length === 0 && <Confetti />}
      <div
        className={cn(
          "journey-card divide-border grid divide-y p-0",
          showPass && "md:grid-cols-2 md:divide-x md:divide-y-0",
        )}
      >
        {showPass && ticket.data?.ticketToken && (
          <section aria-labelledby="onboarding-wallet" className="flex flex-col gap-4 p-6">
            <h2 id="onboarding-wallet" className="type-section-title">
              {t("entranceTicket")}
            </h2>
            <QrCode
              value={ticket.data.ticketToken}
              label={t("entranceTicket")}
              variant="plain"
              showLabel={false}
              showValue={false}
            />
            <WalletButtons purpose="ticket" />
          </section>
        )}
        <GetTheApp />
      </div>
      {me?.soleSponsorEnterpriseId && company?.name ? (
        <CompanyPending id={me.soleSponsorEnterpriseId} name={company.name} />
      ) : null}
      {share && (
        <JourneyCard className="flex flex-wrap items-center justify-between gap-4">
          <div className="min-w-0 space-y-1">
            <h2 className="type-section-title">{t("onboardingStepShare")}</h2>
            <p className="text-muted-foreground text-sm text-pretty">{t("onboardingDescShare")}</p>
          </div>
          <Button type="button" variant="outline" onClick={() => onOpenStep("share")}>
            {t("onboardingShareCreate")}
          </Button>
        </JourneyCard>
      )}
      {open.length > 0 && (
        <section aria-labelledby="onboarding-open" className="space-y-2">
          <h2 id="onboarding-open" className="type-label text-muted-foreground">
            {t("onboardingStillOpen")}
          </h2>
          <ul className="flex flex-wrap gap-2">
            {open.map((step) => (
              <li key={step.step}>
                <Button type="button" variant="outline" onClick={() => onOpenStep(step.step)}>
                  {t(STEP_TITLES[step.step])}
                </Button>
              </li>
            ))}
          </ul>
        </section>
      )}
      <p className="text-muted-foreground text-sm text-pretty">
        {t("onboardingEditLater")}{" "}
        <Link className="underline underline-offset-4" href="/settings/profile">
          {t("myProfile")}
        </Link>
      </p>
      <JourneyDock
        pending={pending}
        primary={
          company
            ? {
                label: company.name
                  ? t("onboardingOpenCompany", { company: company.name })
                  : t("onboardingOpenCompanies"),
                onClick: () => decide("complete", company.href),
              }
            : { label: t("onboardingDone"), onClick: () => decide("complete") }
        }
      />
    </div>
  );
}

/** H73: what waits for a representative after the journey; the button below opens the company. */
function CompanyPending({ id, name }: { id: number; name: string }) {
  const { t } = useLocale();
  const { items } = useCompanyPending(id, useCan(CAPABILITIES.SPONSORS_MANAGE));
  if (!items || !nextPending(items)) return null;
  return (
    <JourneyCard>
      <h2 className="type-section-title">{t("onboardingCompanyPending", { company: name })}</h2>
      <PendingRows items={items} linked={false} />
    </JourneyCard>
  );
}
