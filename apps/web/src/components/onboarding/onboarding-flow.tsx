"use client";

import type { OnboardingAction, OnboardingStep } from "@hackos/shared/onboarding";
import { BellIcon } from "@phosphor-icons/react/dist/csr/Bell";
import { CalendarCheckIcon } from "@phosphor-icons/react/dist/csr/CalendarCheck";
import { ChalkboardTeacherIcon } from "@phosphor-icons/react/dist/csr/ChalkboardTeacher";
import { CheckIcon } from "@phosphor-icons/react/dist/csr/Check";
import { ForkKnifeIcon } from "@phosphor-icons/react/dist/csr/ForkKnife";
import { IdentificationBadgeIcon } from "@phosphor-icons/react/dist/csr/IdentificationBadge";
import { ShareNetworkIcon } from "@phosphor-icons/react/dist/csr/ShareNetwork";
import { UserIcon } from "@phosphor-icons/react/dist/csr/User";
import { useRouter, useSearchParams } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import { ContextualError } from "@/components/common/contextual-error";
import { PageHeader } from "@/components/common/page-header";
import { Spinner } from "@/components/common/spinner";
import {
  CompletionStep,
  LeaveContext,
  type LeaveHandle,
  MentorStep,
  NetworkingStep,
  NotificationsStep,
  ProfileStep,
  ShareStep,
  STEP_DESCRIPTIONS,
  STEP_TITLES,
  type StepProps,
  WelcomeStep,
} from "@/components/onboarding/onboarding-steps";
import { RsvpStep } from "@/components/onboarding/rsvp-step";
import { Button } from "@/components/ui/button";
import { useServerResource } from "@/hooks/use-server-resource";
import { apiErrorText } from "@/lib/api-error-text";
import { useGithubReturn } from "@/lib/github-link";
import { pickText, useLocale } from "@/lib/i18n";
import {
  APP_HOME_PATH,
  currentStep,
  decideStep,
  deferUntilTomorrow,
  forPerson,
  markOnboardingOffered,
  type OnboardingState,
  openSteps,
  pendingSteps,
  readOnboarding,
} from "@/lib/onboarding";
import { safeReturnPath } from "@/lib/return-path";
import { useSessionContext } from "@/lib/session";
import { toast } from "@/lib/toast";
import type { Language } from "@/lib/types";
import { cn } from "@/lib/utils";

/**
 * The resumable onboarding journey. The server resolves every step's status and
 * allowed decisions; this renders one step at a time, persists each answer
 * (complete, skip, defer, decline) and lands on the next open step. Nothing
 * here gates event access: the shell stays reachable and the journey can be left
 * at any point and picked up again from /onboarding.
 */
export function OnboardingFlow() {
  const { t, language } = useLocale();
  const router = useRouter();
  const params = useSearchParams();
  useGithubReturn();
  const { me, refresh } = useSessionContext();
  // Where Later and Finish return: the page the person came for, else the app home.
  const leaveTo = safeReturnPath(params.get("next"), APP_HOME_PATH);
  const state = useServerResource(["me", "onboarding"], (signal) => readOnboarding(signal));
  const [busy, setBusy] = useState(false);
  const [local, setLocal] = useState<OnboardingStep | null>(null);
  const moved = useRef(false);
  // The shown step's unsaved edits, and where the person was heading when they left it.
  const leave = useRef<LeaveHandle | null>(null);
  const heading = useRef<{ step: OnboardingStep; at: number } | null>(null);
  // Steps still open when the journey was entered: finished ones are not listed again.
  const started = useRef<ReadonlySet<OnboardingStep> | null>(null);
  const [intro, setIntro] = useState(() => params.get("step") === null);

  useEffect(() => {
    if (me) markOnboardingOffered(me.id);
  }, [me]);

  const data = state.data && me ? forPerson(state.data, me) : null;
  const requested = local ?? params.get("step");
  const step = data ? currentStep(data, requested) : null;
  if (data && started.current === null)
    started.current = new Set(openSteps(data).map((item) => item.step));
  // Same notion of "open" as the banner that links here, or Continue would bounce back.
  const nothingOpen =
    data !== null && openSteps(data).length + pendingSteps(data).length === 0 && !requested;
  useEffect(() => {
    if (nothingOpen) router.replace(leaveTo);
  }, [nothingOpen, router, leaveTo]);

  /** One writer for the step in the URL, guarded so an unchanged value never touches history (R003). */
  const show = useCallback(
    (next: OnboardingStep) => {
      moved.current = true;
      setLocal(next);
      const query = new URLSearchParams(window.location.search);
      if (query.get("step") !== next) {
        // Keep `next` (where Later returns) while the step changes.
        const target = new URLSearchParams({ step: next });
        const back = query.get("next");
        if (back) target.set("next", back);
        router.replace(`/onboarding?${target}`, { scroll: false });
      }
    },
    [router],
  );

  const decide = useCallback(
    async (from: OnboardingStep, action: OnboardingAction) => {
      setBusy(true);
      try {
        // Revisiting a step that was already answered must not be refused: the answer
        // stands, so move on without writing (only declining networking still applies).
        const answered = state.data?.steps.find((item) => item.step === from)?.status;
        const settled =
          (answered === "completed" || answered === "skipped" || answered === "declined") &&
          !(from === "networking" && action === "decline");
        if (!settled)
          await decideStep(from, action, action === "defer" ? deferUntilTomorrow() : undefined);
        const fresh = await readOnboarding();
        state.mutate(fresh);
        void refresh();
        const index = fresh.steps.findIndex((item) => item.step === from);
        const after = fresh.steps.slice(index + 1);
        const next =
          after.find((item) => item.status === "pending") ??
          pendingSteps(fresh)[0] ??
          after.find((item) => item.status === "deferred") ??
          fresh.steps.find((item) => item.step === "completion");
        // Leaving through a marker saved the step first: continue to where they pointed.
        const target = heading.current;
        heading.current = null;
        if (target && Date.now() - target.at < 10_000) show(target.step);
        else if (from === "completion" || !next) router.push(leaveTo);
        else show(next.step);
      } catch (cause) {
        toast.error(apiErrorText(cause, t, t("onboardingCouldNotSave")), {
          compactTitle: t(STEP_TITLES[from]),
        });
      } finally {
        setBusy(false);
      }
    },
    [refresh, router, show, state, t, leaveTo],
  );

  /**
   * Progress markers: edits on the shown step are validated and saved first, never
   * dropped. A form that does not validate keeps the person on the step with its
   * own errors; a saved step then continues to the marker they chose.
   */
  async function goTo(target: OnboardingStep) {
    const handle = leave.current;
    if (!handle?.dirty || target === step?.step) return show(target);
    if (handle.draft) {
      if (await handle.draft()) show(target);
      return;
    }
    heading.current = { step: target, at: Date.now() };
    handle.submit?.();
  }

  /** Turned down from the entry list: stay there with what is left. */
  async function declineMentoring() {
    setBusy(true);
    try {
      await decideStep("mentor_profile", "decline");
      state.mutate(await readOnboarding());
      void refresh();
    } catch (cause) {
      toast.error(apiErrorText(cause, t, t("onboardingCouldNotSave")), {
        compactTitle: t(STEP_TITLES.mentor_profile),
      });
    } finally {
      setBusy(false);
    }
  }

  if (state.error)
    return (
      <ContextualError
        message={apiErrorText(state.error, t, t("onboardingCouldNotLoad"))}
        onRetry={state.reload}
      />
    );
  if (!data || !step || nothingOpen) return <Spinner className="size-6" />;

  const props: StepProps = {
    allowed: step.actions,
    pending: busy,
    decide: (action) => void decide(step.step, action),
  };
  const numbered = data.steps.filter(
    (item) =>
      item.step !== "welcome" &&
      item.step !== "completion" &&
      (started.current?.has(item.step) || item.step === step.step),
  );
  const first = currentStep(data, null);
  if (
    intro &&
    first &&
    first.step !== "welcome" &&
    first.step !== "completion" &&
    step.step === first.step
  )
    return (
      <Intro
        steps={openSteps(data)}
        pending={busy}
        onNotTechnical={() => void declineMentoring()}
        onStart={() => {
          setIntro(false);
          show(first.step);
        }}
        onLater={() => router.push(leaveTo)}
      />
    );

  return (
    <div className="space-y-8">
      <PageHeader title={t(STEP_TITLES[step.step])} />
      <Stepper steps={numbered} current={step.step} onGo={(target) => void goTo(target)} />
      <LeaveContext.Provider value={leave}>
        <section aria-labelledby="onboarding-step">
          <span id="onboarding-step" className="sr-only">
            {t(STEP_TITLES[step.step])}
          </span>
          <StepBody
            language={language}
            step={step.step}
            props={props}
            state={data}
            onOpenStep={show}
          />
        </section>
      </LeaveContext.Provider>
    </div>
  );
}

function StepBody({
  language,
  step,
  props,
  state,
  onOpenStep,
}: {
  language: Language;
  step: OnboardingStep;
  props: StepProps;
  state: OnboardingState;
  onOpenStep: (step: OnboardingStep) => void;
}) {
  switch (step) {
    case "welcome":
      return <WelcomeStep {...props} message={welcomeText(state, language)} />;
    case "profile":
      return <ProfileStep {...props} part="identity" />;
    case "dietary":
      return <ProfileStep {...props} part="dietary" />;
    case "networking":
      return <NetworkingStep {...props} />;
    case "mentor_profile":
      return <MentorStep {...props} />;
    case "rsvp":
      return <RsvpStep {...props} />;
    case "notifications":
      return <NotificationsStep {...props} />;
    case "share":
      return <ShareStep {...props} />;
    case "completion":
      return <CompletionStep {...props} state={state} onOpenStep={onOpenStep} />;
  }
}

function welcomeText(state: OnboardingState, language: Language): string {
  const message = state.welcomeMessage;
  return message ? pickText({ es: "", gl: "", en: "", ...message }, language) : "";
}

const STEP_ICONS: Partial<Record<OnboardingStep, typeof UserIcon>> = {
  profile: UserIcon,
  dietary: ForkKnifeIcon,
  networking: IdentificationBadgeIcon,
  mentor_profile: ChalkboardTeacherIcon,
  rsvp: CalendarCheckIcon,
  notifications: BellIcon,
  share: ShareNetworkIcon,
};

/**
 * Progress through the numbered steps: one segment per step, labelled from sm up.
 * Every segment is a marker the person can jump to (edits are saved first, see goTo).
 */
function Stepper({
  steps,
  current,
  onGo,
}: {
  steps: { step: OnboardingStep; status: string }[];
  current: OnboardingStep;
  onGo: (step: OnboardingStep) => void;
}) {
  const { t } = useLocale();
  const position = steps.findIndex((item) => item.step === current);
  return (
    <nav aria-label={t("onboardingProgress")} className="space-y-3">
      {position >= 0 && (
        <p className="type-label text-muted-foreground tabular-nums">
          {t("onboardingStepOf", { n: position + 1, total: steps.length })}
        </p>
      )}
      <ol className="flex gap-2">
        {steps.map((item) => {
          const done = item.status === "completed";
          const active = item.step === current;
          return (
            <li key={item.step} className="min-w-0 flex-1">
              <button
                type="button"
                onClick={() => onGo(item.step)}
                aria-current={active ? "step" : undefined}
                aria-label={`${t(STEP_TITLES[item.step])}${done ? ` · ${t("onboardingStatusDone")}` : ""}`}
                className="button-interaction group block w-full space-y-2 rounded-sm py-1 text-left"
              >
                <span
                  aria-hidden
                  className={cn(
                    "block h-1.5 rounded-full transition-colors",
                    done
                      ? "bg-success"
                      : active
                        ? "bg-primary"
                        : "bg-border group-hover:bg-muted-foreground/40",
                  )}
                />
                <span
                  aria-hidden
                  className={cn(
                    "hidden items-center gap-1 truncate text-sm sm:flex",
                    active ? "text-foreground font-medium" : "text-muted-foreground",
                  )}
                >
                  {done && <CheckIcon weight="bold" className="text-success size-3.5 shrink-0" />}
                  <span className="truncate">{t(STEP_TITLES[item.step])}</span>
                </span>
              </button>
            </li>
          );
        })}
      </ol>
    </nav>
  );
}

/** Entry page: what is left, before the first step. */
function Intro({
  steps,
  onStart,
  onLater,
  pending,
  onNotTechnical,
}: {
  steps: { step: OnboardingStep; actions: readonly OnboardingAction[] }[];
  pending: boolean;
  onNotTechnical: () => void;
  onStart: () => void;
  onLater: () => void;
}) {
  const { t } = useLocale();
  const { me } = useSessionContext();
  return (
    <div className="space-y-8">
      <PageHeader
        title={me?.name ? t("onboardingGreeting", { name: me.name }) : t("onboardingIntroTitle")}
        meta={t("onboardingIntroSub")}
      />
      <ol>
        {steps.map((item, index) => {
          const Icon = STEP_ICONS[item.step];
          const description = STEP_DESCRIPTIONS[item.step];
          const last = index === steps.length - 1;
          return (
            <li key={item.step} className="relative flex gap-4 pb-6 last:pb-0">
              {!last && (
                <span aria-hidden className="bg-border absolute top-10 bottom-0 left-5 w-px" />
              )}
              <span className="bg-primary/10 text-primary flex size-10 shrink-0 items-center justify-center rounded-full">
                {Icon ? <Icon aria-hidden weight="duotone" className="size-5" /> : index + 1}
              </span>
              <div className="min-w-0 pt-1.5">
                <p className="font-medium">{t(STEP_TITLES[item.step])}</p>
                {description && (
                  <p className="text-muted-foreground max-w-prose text-sm text-pretty">
                    {t(description)}
                  </p>
                )}
                {item.step === "mentor_profile" && item.actions.includes("decline") && (
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    className="mt-2"
                    disabled={pending}
                    onClick={onNotTechnical}
                  >
                    {t("onboardingNotTechnical")}
                  </Button>
                )}
              </div>
            </li>
          );
        })}
      </ol>
      <div className="flex flex-wrap items-center justify-end gap-2">
        <Button type="button" variant="ghost" onClick={onLater}>
          {t("onboardingLater")}
        </Button>
        <Button type="button" onClick={onStart}>
          {t("onboardingStart")}
        </Button>
      </div>
    </div>
  );
}
