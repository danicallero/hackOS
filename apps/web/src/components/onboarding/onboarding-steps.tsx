"use client";

import type {
  OnboardingAction,
  OnboardingStep,
  ResolvedOnboardingStep,
} from "@hackos/shared/onboarding";
import { ArrowRightIcon } from "@phosphor-icons/react/dist/csr/ArrowRight";
import { GithubLogoIcon } from "@phosphor-icons/react/dist/csr/GithubLogo";
import { HandHeartIcon } from "@phosphor-icons/react/dist/csr/HandHeart";
import { ProhibitIcon } from "@phosphor-icons/react/dist/csr/Prohibit";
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
import { flushSync } from "react-dom";
import { AvailabilityEditor } from "@/app/(app)/help-desk/availability-editor";
import { ChoiceCard, ChoiceGroup } from "@/components/common/choice-card";
import { ContextualError } from "@/components/common/contextual-error";
import { QrCode } from "@/components/common/qr-code";
import { Spinner } from "@/components/common/spinner";
import { WalletButtons } from "@/components/common/wallet-buttons";
import { Confetti } from "@/components/onboarding/confetti";
import { JourneyDock } from "@/components/onboarding/journey/journey-dock";
import { JourneyCard, usePartHeading } from "@/components/onboarding/journey/journey-stage";
import {
  emailChoiceItems,
  initialEmailChoices,
  NotificationChoices,
} from "@/components/onboarding/notification-choices";
import { useShareEvent } from "@/components/onboarding/share-card-preview";
import { SocialSharing } from "@/components/onboarding/social-sharing";
import { MentorProfileEditor } from "@/components/profile/mentor-profile-editor";
import { PersonalDetails } from "@/components/profile/personal-details";
import { ProfilePhoto } from "@/components/profile/profile-photo";
import { PublicProfileCard } from "@/components/profile/public-profile-card";
import { Button } from "@/components/ui/button";
import { useOwnHelperProfile } from "@/hooks/use-own-helper-profile";
import { useServerResource } from "@/hooks/use-server-resource";
import { apiErrorText } from "@/lib/api-error-text";
import { type MessageKey, useLocale } from "@/lib/i18n";
import { logisticsApi } from "@/lib/logistics";
import { notificationsApi, type PreferencesResponse } from "@/lib/notifications";
import { companyHome, type OnboardingState, readOnboarding } from "@/lib/onboarding";
import { useSessionContext } from "@/lib/session";
import type { Me } from "@/lib/types";
import { cn } from "@/lib/utils";

/** What every step receives: the decision callback and which decisions the server allows. */
export interface StepProps {
  allowed: readonly OnboardingAction[];
  /** The stored answer: a finished step reopens as an edit, not as the first-time question. */
  status: ResolvedOnboardingStep["status"];
  pending: boolean;
  /** Persist a decision for this step and move on: to `leaveFor` when given, else to the next step. */
  decide: (action: OnboardingAction, leaveFor?: string) => void;
}

/**
 * What leaving a step through the progress markers needs from it: whether it holds
 * unsaved edits, and how to save them. `draft` saves without answering the step
 * (networking, where only the explicit Create is consent); otherwise `submit`
 * runs the step's own form, so validation and the save are the form's.
 */
export interface LeaveHandle {
  dirty: boolean;
  submit?: () => void;
  draft?: () => Promise<boolean>;
}
export const LeaveContext = createContext<MutableRefObject<LeaveHandle | null> | null>(null);

/** Registers the step's unsaved-edit handle with the journey while it is shown. */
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

export const STEP_TITLES: Record<OnboardingStep, MessageKey> = {
  welcome: "onboardingStepWelcome",
  profile: "onboardingStepProfile",
  dietary: "onboardingStepDietary",
  networking: "onboardingStepNetworking",
  mentor_profile: "onboardingStepMentor",
  rsvp: "onboardingStepRsvp",
  notifications: "onboardingStepNotifications",
  share: "onboardingStepShare",
  completion: "onboardingStepCompletion",
};

/** One line on what each step is for, shown on the intro page. */
export const STEP_DESCRIPTIONS: Partial<Record<OnboardingStep, MessageKey>> = {
  profile: "onboardingDescProfile",
  dietary: "onboardingDescDietary",
  networking: "onboardingDescNetworking",
  mentor_profile: "onboardingDescMentor",
  rsvp: "onboardingDescRsvp",
  notifications: "onboardingDescNotifications",
  share: "onboardingDescShare",
};

/** Why the event asks, at the top of the step; the networking and mentor ones open their question. */
export const STEP_LEADS: Partial<Record<OnboardingStep, MessageKey>> = {
  profile: "onboardingLeadProfile",
  dietary: "onboardingLeadDietary",
  networking: "onboardingLeadNetworking",
  mentor_profile: "onboardingLeadMentor",
  rsvp: "onboardingLeadRsvp",
  share: "onboardingShareLead",
};

/** Steps whose answers live in My profile: say where to change them afterwards. */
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

/** Create and decline are distinct persisted answers; consent is only the explicit create. */
export function NetworkingStep({ decide, status }: StepProps) {
  // Leaving with edits keeps them as a draft; only the explicit Create is consent.
  const [dirty, setDirty] = useState(false);
  const saveDraft = useRef<(() => Promise<boolean>) | null>(null);
  const draft = useCallback(async () => (await saveDraft.current?.()) ?? true, []);
  useLeaveHandle({ dirty, draft });
  return (
    <PublicProfileCard
      onDirtyChange={setDirty}
      onboarding={{
        onFinished: (choice) => decide(choice === "create" ? "complete" : "decline"),
        published: status === "completed",
        saveDraft,
      }}
    />
  );
}

/** Whether to mentor first, then what with, then when; reaching the end publishes. */
export function MentorStep(props: StepProps) {
  const { t } = useLocale();
  const own = useOwnHelperProfile();
  const [dirty, setDirty] = useState(false);
  const published = props.status === "completed";
  const [phase, setPhase] = useState<"ask" | "what" | "when">(published ? "what" : "ask");
  const [answer, setAnswer] = useState<"mentor" | "decline" | null>(null);
  // Only the last button is the opt-in: leaving through a marker keeps the edits unpublished.
  const [publishing, setPublishing] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  const heading = usePartHeading(phase);
  const leaving = useRef<((saved: boolean) => void) | null>(null);
  const save = useCallback((publish: boolean) => {
    flushSync(() => setPublishing(publish));
    root.current?.querySelector("form")?.requestSubmit();
  }, []);
  const draft = useCallback(
    () =>
      new Promise<boolean>((resolve) => {
        leaving.current = resolve;
        save(false);
      }),
    [save],
  );
  useLeaveHandle({ dirty, draft });
  function finish() {
    const leave = leaving.current;
    leaving.current = null;
    if (leave && !publishing) leave(true);
    else props.decide("complete");
  }
  return (
    <div ref={root} className="space-y-6">
      {phase === "ask" && (
        <section aria-labelledby="onboarding-mentor-question" className="space-y-3">
          <h2
            ref={heading}
            tabIndex={-1}
            id="onboarding-mentor-question"
            className="type-section-title"
          >
            {t("onboardingMentorQuestion")}
          </h2>
          <ChoiceGroup labelledBy="onboarding-mentor-question" className="space-y-3">
            <ChoiceCard
              icon={HandHeartIcon}
              title={t("onboardingMentorYes")}
              body={t("onboardingMentorYesBody")}
              checked={answer === "mentor"}
              disabled={props.pending}
              onSelect={() => setAnswer("mentor")}
            />
            {props.allowed.includes("decline") && (
              <ChoiceCard
                icon={ProhibitIcon}
                title={t("onboardingNotTechnical")}
                body={t("onboardingNotTechnicalBody")}
                checked={answer === "decline"}
                disabled={props.pending}
                onSelect={() => setAnswer("decline")}
              />
            )}
          </ChoiceGroup>
          <JourneyDock
            pending={props.pending}
            primary={{
              label: t("onboardingContinue"),
              disabled: !answer,
              onClick: () => (answer === "decline" ? props.decide("decline") : setPhase("what")),
            }}
          />
        </section>
      )}
      {phase !== "ask" && (
        <div className="space-y-1">
          <h2 ref={heading} tabIndex={-1} className="type-section-title">
            {t(phase === "what" ? "onboardingMentorWhat" : "onboardingMentorWhen")}
          </h2>
          {phase === "when" && (
            <p className="text-muted-foreground max-w-prose text-sm text-pretty">
              {t("onboardingMentorWhenBody")}
            </p>
          )}
        </div>
      )}
      <JourneyCard hidden={phase === "ask"}>
        <MentorProfileEditor
          onDirtyChange={setDirty}
          onSaved={finish}
          guidedPhase={phase === "when" ? "when" : "what"}
          publishOnSave={publishing || published}
          // When the mentor plans to be at the venue; each change saves on its own (H62).
          extra={
            own.data?.eligible ? (
              <AvailabilityEditor profile={own.data} onSaved={own.mutate} />
            ) : null
          }
        />
      </JourneyCard>
      {phase === "what" && (
        <JourneyDock
          onBack={published ? undefined : () => setPhase("ask")}
          primary={{ label: t("onboardingContinue"), onClick: () => setPhase("when") }}
        />
      )}
      {phase === "when" && (
        <JourneyDock
          onBack={() => setPhase("what")}
          primary={{
            label: t(published ? "onboardingContinue" : "onboardingMentorPublish"),
            onClick: () => save(true),
          }}
        />
      )}
      {phase !== "ask" && <ChangeLaterNote tab="mentoring" />}
    </div>
  );
}

export function NotificationsStep(props: StepProps) {
  const { t } = useLocale();
  const { refresh } = useSessionContext();
  const [prefs, setPrefs] = useState<PreferencesResponse | null>(null);
  const [email, setEmail] = useState<Record<string, boolean>>({});
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);

  // biome-ignore lint/correctness/useExhaustiveDependencies: attempt retries the read.
  useEffect(() => {
    let active = true;
    notificationsApi
      .getPreferences()
      .then((loaded) => {
        if (!active) return;
        setPrefs(loaded);
        setEmail(initialEmailChoices(loaded));
        setError(null);
      })
      .catch(
        (cause) => active && setError(apiErrorText(cause, t, t("couldNotLoadPreferencesToast"))),
      );
    return () => {
      active = false;
    };
  }, [attempt, t]);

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
        <ContextualError message={error} onRetry={() => setAttempt((n) => n + 1)} />
      ) : (
        <Spinner className="size-5" />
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

/** The share card for the signed-in person; `onContinue` only inside the journey. */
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
  if (!me || !event) return <Spinner className="size-5" />;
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

/**
 * The card's role line in the reader's language: the company a sponsor representative
 * comes with, otherwise how the person attends. The stored role name is an
 * organizer's label and stays the fallback for unknown attendance.
 */
function useShareRoleLabel(): string | null {
  const { t } = useLocale();
  const { me } = useSessionContext();
  const journey = useServerResource(["me", "onboarding"], (signal) => readOnboarding(signal));
  const kind = me?.attendanceKind ?? null;
  const companies = journey.data?.companies ?? [];
  if (kind === "sponsor" && companies.length === 1) return companies[0].name;
  return kind ? t(SHARE_ROLE[kind]) : (me?.visibleRoleName ?? null);
}

const SHARE_ROLE: Record<NonNullable<Me["attendanceKind"]>, MessageKey> = {
  participant: "shareRoleParticipant",
  mentor: "shareRoleMentor",
  sponsor: "shareRoleSponsor",
  staff: "shareRoleStaff",
};

export function ShareStep({ decide }: StepProps) {
  return <ShareCard hideTitle guided onContinue={() => decide("complete")} />;
}

/** Store listings of the HackUDC OS mobile app. */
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
          className="button-interaction inline-flex rounded-md"
        >
          {/* biome-ignore lint/performance/noImgElement: official store badge, must not be re-processed by next/image */}
          <img src={`/store-badges/${store.src}`} alt={store.name} className="h-10 w-auto" />
        </a>
      ))}
      <Button asChild variant="link" size="sm">
        <a href={APP_STORE_LINKS.apk}>
          <GithubLogoIcon aria-hidden="true" />
          {t("onboardingDownloadApk")}
        </a>
      </Button>
    </div>
  );
}

/** Suggests the mobile app: schedule, live queue and notifications. */
export function GetTheApp() {
  const { t } = useLocale();
  return (
    <section
      aria-labelledby="onboarding-app"
      className="flex flex-col items-center justify-center gap-4 p-6 text-center"
    >
      <div className="space-y-1">
        <h2 id="onboarding-app" className="type-section-title">
          {t("onboardingGetApp")}
        </h2>
        <p className="text-muted-foreground text-sm text-pretty">{t("onboardingGetAppBody")}</p>
      </div>
      <StoreLinks className="justify-center" />
    </section>
  );
}

/** Where a still-open step can be finished later, so nothing needs to be remembered. */
export function CompletionStep({
  state,
  onOpenStep,
  decide,
  pending,
}: StepProps & { state: OnboardingState; onOpenStep: (step: OnboardingStep) => void }) {
  const { t } = useLocale();
  const { me, isPureApplicant } = useSessionContext();
  // The ticket appears only when there is one to add.
  const ticket = useServerResource(["me-ticket"], () => logisticsApi.myTicket());
  const showPass = me?.hasEventAccess && !isPureApplicant && Boolean(ticket.data?.ticketToken);
  // A representative's own work (challenge, talk, merch) is on their company's page (H73).
  const company = companyHome(me, state.companies);
  const open = state.steps.filter(
    (step) =>
      step.step !== "completion" &&
      step.step !== "welcome" &&
      (step.status === "pending" || step.status === "deferred" || step.status === "skipped"),
  );
  return (
    <div className="space-y-6">
      {open.length === 0 && (
        <>
          <Confetti />
          <p className="text-lg text-pretty">{t("onboardingCompletionBody")}</p>
        </>
      )}
      <div
        className={cn(
          "journey-card divide-border grid divide-y p-0",
          showPass && "md:grid-cols-2 md:divide-x md:divide-y-0",
        )}
      >
        {showPass && ticket.data?.ticketToken && (
          <section
            aria-labelledby="onboarding-wallet"
            className="flex flex-col items-center gap-4 p-6"
          >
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
            <WalletButtons purpose="ticket" className="justify-center" />
          </section>
        )}
        <GetTheApp />
      </div>
      {open.length > 0 && (
        <section aria-labelledby="onboarding-open" className="space-y-2">
          <h2 id="onboarding-open" className="type-label text-muted-foreground">
            {t("onboardingStillOpen")}
          </h2>
          <ul className="flex flex-wrap gap-2">
            {open.map((step) => (
              <li key={step.step}>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => onOpenStep(step.step)}
                >
                  {t(STEP_TITLES[step.step])}
                  <ArrowRightIcon aria-hidden="true" />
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
