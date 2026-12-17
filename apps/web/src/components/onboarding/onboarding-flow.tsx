"use client";

import type { OnboardingAction, OnboardingStep } from "@hackos/shared/onboarding";
import { ArrowLeftIcon } from "@phosphor-icons/react/dist/csr/ArrowLeft";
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
import { DietaryStep } from "@/components/onboarding/dietary-step";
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
  STEP_LEADS,
  STEP_TITLES,
  type StepProps,
} from "@/components/onboarding/onboarding-steps";
import { RsvpStep } from "@/components/onboarding/rsvp-step";
import { Button } from "@/components/ui/button";
import { Progress } from "@/components/ui/progress";
import { useServerResource } from "@/hooks/use-server-resource";
import { apiErrorText } from "@/lib/api-error-text";
import { useGithubReturn } from "@/lib/github-link";
import { type MessageKey, pickText, useLocale } from "@/lib/i18n";
import {
  APP_HOME_PATH,
  currentStep,
  decideStep,
  deferUntilTomorrow,
  forPerson,
  markOnboardingOffered,
  needsReview,
  nextStep,
  type OnboardingState,
  openSteps,
  pendingSteps,
  questionSteps,
  readOnboarding,
} from "@/lib/onboarding";
import { safeReturnPath } from "@/lib/return-path";
import { useSessionContext } from "@/lib/session";
import { toast } from "@/lib/toast";
import type { Language } from "@/lib/types";
import { cn } from "@/lib/utils";

type ListedStep = OnboardingState["steps"][number];

/** Whether deciding `action` on this step says something the server does not already hold. */
function changesAnswer(step: ListedStep | undefined, action: OnboardingAction): boolean {
  if (!step || step.status === "pending" || step.status === "deferred") return true;
  if (step.step === "networking" && action === "decline") return true;
  return action === "complete" && (step.status !== "completed" || step.decided === false);
}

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
  const page = useRef<HTMLDivElement>(null);
  const [overview, setOverview] = useState<"entry" | "reopened" | null>(() =>
    params.get("step") === null ? "entry" : null,
  );

  useEffect(() => {
    if (me) markOnboardingOffered(me.id);
  }, [me]);

  const data = state.data && me ? forPerson(state.data, me) : null;
  const requested = local ?? params.get("step");
  const step = data ? currentStep(data, requested) : null;
  // Same notion of "open" as the banner that links here, or Continue would bounce back.
  const nothingOpen =
    data !== null && openSteps(data).length + pendingSteps(data).length === 0 && !requested;
  useEffect(() => {
    if (nothingOpen) router.replace(leaveTo);
  }, [nothingOpen, router, leaveTo]);

  // A new step starts at its top, also for a screen reader; the first one keeps the page's own focus.
  // biome-ignore lint/correctness/useExhaustiveDependencies: runs when the shown step changes.
  useEffect(() => {
    if (!moved.current) return;
    const heading = page.current?.querySelector<HTMLElement>("h1");
    page.current?.scrollIntoView?.({ block: "start" });
    if (heading) {
      heading.tabIndex = -1;
      heading.focus({ preventScroll: true });
    }
  }, [step?.step, overview]);

  /** One writer for the step in the URL, guarded so an unchanged value never touches history (R003). */
  const show = useCallback(
    (next: OnboardingStep) => {
      moved.current = true;
      setOverview(null);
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
        const decided = state.data?.steps.find((item) => item.step === from);
        // Going through a finished step again leaves its answer alone.
        if (changesAnswer(decided, action))
          await decideStep(from, action, action === "defer" ? deferUntilTomorrow() : undefined);
        const fresh = await readOnboarding();
        state.mutate(fresh);
        void refresh();
        const next = nextStep(me ? forPerson(fresh, me) : fresh, from);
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
    [me, refresh, router, show, state, t, leaveTo],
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

  /** Turned down from the overview: stay there with what is left. */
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
    status: step.status,
    pending: busy,
    decide: (action) => void decide(step.step, action),
  };
  const steps = questionSteps(data);
  const next = nextStep(data);
  // Straight to the end when it is all that is left, unless the person asked for the overview.
  const shownOverview =
    overview === "reopened" ||
    (overview === "entry" && (next?.step !== "completion" || openSteps(data).length > 0)) ||
    step.step === "welcome";
  if (shownOverview)
    return (
      <div ref={page}>
        <Overview
          steps={steps}
          message={welcomeText(data, language)}
          pending={busy}
          onNotTechnical={() => void declineMentoring()}
          onOpen={show}
          onStart={() => {
            const welcome = data.steps.find((item) => item.step === "welcome");
            if (welcome?.status === "pending") void decide("welcome", "complete");
            else if (next) show(next.step);
          }}
          onLater={() => router.push(leaveTo)}
        />
      </div>
    );

  const lead = STEP_LEADS[step.step];
  const position = steps.findIndex((item) => item.step === step.step);
  const previous = position > 0 ? steps[position - 1].step : null;
  return (
    <div ref={page} className="space-y-6">
      <PageHeader title={t(STEP_TITLES[step.step])} />
      <div className="space-y-2">
        <div className="flex min-h-(--target-min) items-center justify-between gap-3">
          <Button
            type="button"
            variant="ghost"
            size="sm"
            className="-ml-3 min-w-0"
            onClick={() => {
              if (previous) return void goTo(previous);
              moved.current = true;
              setOverview("reopened");
            }}
          >
            <ArrowLeftIcon aria-hidden="true" />
            <span className="truncate">
              {t(previous ? STEP_TITLES[previous] : "onboardingOverview")}
            </span>
          </Button>
          {position >= 0 && (
            <p className="type-label text-muted-foreground shrink-0 tabular-nums">
              {t("onboardingStepOf", { n: position + 1, total: steps.length })}
            </p>
          )}
        </div>
        <Stepper steps={steps} current={step.step} onGo={(target) => void goTo(target)} />
      </div>
      <LeaveContext.Provider value={leave}>
        <section
          key={step.step}
          aria-label={t(STEP_TITLES[step.step])}
          className={cn(
            "space-y-6",
            moved.current && "animate-in fade-in slide-in-from-bottom-2 duration-300",
          )}
        >
          {lead && <p className="max-w-prose text-pretty">{t(lead)}</p>}
          <StepBody step={step.step} props={props} state={data} onOpenStep={show} />
        </section>
      </LeaveContext.Provider>
    </div>
  );
}

function StepBody({
  step,
  props,
  state,
  onOpenStep,
}: {
  step: OnboardingStep;
  props: StepProps;
  state: OnboardingState;
  onOpenStep: (step: OnboardingStep) => void;
}) {
  switch (step) {
    case "welcome":
      return null;
    case "profile":
      return <ProfileStep {...props} />;
    case "dietary":
      return <DietaryStep {...props} />;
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

const DONE_STATUS: Partial<Record<ListedStep["status"], MessageKey>> = {
  completed: "onboardingStatusDone",
  skipped: "onboardingStatusSkipped",
  declined: "onboardingStatusSkipped",
  deferred: "onboardingStatusDeferred",
};

/** What the person already said about a step; null while it is still to be answered or read back. */
function statusKey(step: ListedStep): MessageKey | null {
  return needsReview(step) ? null : (DONE_STATUS[step.status] ?? null);
}

/**
 * Progress through the steps: one segment each, finished ones included, and every
 * segment opens its step (edits on the shown one are saved first, see goTo).
 */
function Stepper({
  steps,
  current,
  onGo,
}: {
  steps: ListedStep[];
  current: OnboardingStep;
  onGo: (step: OnboardingStep) => void;
}) {
  const { t } = useLocale();
  return (
    <nav aria-label={t("onboardingProgress")}>
      <ol className="flex gap-1.5">
        {steps.map((item) => {
          const done = item.status === "completed" && !needsReview(item);
          const active = item.step === current;
          const status = statusKey(item);
          const title = t(STEP_TITLES[item.step]);
          return (
            <li key={item.step} className="min-w-0 flex-1">
              <button
                type="button"
                onClick={() => onGo(item.step)}
                title={title}
                aria-current={active ? "step" : undefined}
                aria-label={status ? `${title}, ${t(status)}` : title}
                className="button-interaction group block w-full rounded-sm py-2"
              >
                <span
                  aria-hidden
                  className={cn(
                    "block h-1.5 rounded-full transition-colors",
                    active
                      ? "bg-primary"
                      : done
                        ? "bg-success"
                        : "bg-border group-hover:bg-muted-foreground/40",
                  )}
                />
              </button>
            </li>
          );
        })}
      </ol>
    </nav>
  );
}

/**
 * The way in and back in: what the event is asking for and why. On a return it also shows
 * how far the person got, and every finished step can be opened to change its answer.
 */
function Overview({
  steps,
  message,
  onStart,
  onLater,
  onOpen,
  pending,
  onNotTechnical,
}: {
  steps: ListedStep[];
  /** The organizer's own welcome, when there is one. */
  message: string;
  pending: boolean;
  onNotTechnical: () => void;
  onOpen: (step: OnboardingStep) => void;
  onStart: () => void;
  onLater: () => void;
}) {
  const { t } = useLocale();
  const { me } = useSessionContext();
  // An edition nobody has named yet carries its key as the name.
  const event = me?.edition?.name === me?.edition?.eventKey ? undefined : me?.edition?.name;
  const done = steps.filter((item) => statusKey(item) && item.status !== "deferred").length;
  // Data from the invite form is not progress: only an answer given here makes this a return.
  const resuming = steps.some((item) => item.decided);
  return (
    <div className="space-y-8">
      <PageHeader
        title={
          resuming
            ? t("onboardingResumeTitle")
            : event
              ? t("onboardingWelcomeTitle", { event })
              : t("onboardingIntroTitle")
        }
        meta={
          resuming
            ? t("onboardingResumeSub", { done, total: steps.length })
            : t("onboardingIntroSub")
        }
      />
      {resuming && (
        <Progress
          className="h-1.5"
          value={(done / steps.length) * 100}
          aria-label={t("onboardingProgress")}
        />
      )}
      {message && <p className="max-w-prose whitespace-pre-line text-pretty">{message}</p>}
      <ol>
        {steps.map((item, index) => (
          <OverviewRow
            key={item.step}
            item={item}
            last={index === steps.length - 1}
            pending={pending}
            onOpen={() => onOpen(item.step)}
            onNotTechnical={onNotTechnical}
          />
        ))}
      </ol>
      <div className="flex flex-wrap items-center justify-end gap-2">
        <Button type="button" variant="ghost" onClick={onLater}>
          {t("onboardingLater")}
        </Button>
        <Button type="button" disabled={pending} loading={pending} onClick={onStart}>
          {t(resuming ? "onboardingContinue" : "onboardingStart")}
        </Button>
      </div>
    </div>
  );
}

function OverviewRow({
  item,
  last,
  pending,
  onOpen,
  onNotTechnical,
}: {
  item: ListedStep;
  last: boolean;
  pending: boolean;
  onOpen: () => void;
  onNotTechnical: () => void;
}) {
  const { t } = useLocale();
  const { me } = useSessionContext();
  const Icon = STEP_ICONS[item.step] ?? UserIcon;
  const description = STEP_DESCRIPTIONS[item.step];
  const status = statusKey(item);
  const done = item.status === "completed" && status !== null;
  const title = t(STEP_TITLES[item.step]);
  const readOnly = item.step === "dietary" && me?.dietaryLocked;
  return (
    <li className="relative flex gap-4 pb-6 last:pb-0">
      {!last && <span aria-hidden className="bg-border absolute top-10 bottom-0 left-5 w-px" />}
      <span
        className={cn(
          "flex size-10 shrink-0 items-center justify-center rounded-full",
          done
            ? "bg-success/15 text-success"
            : status
              ? "bg-muted text-muted-foreground"
              : "bg-primary/10 text-primary",
        )}
      >
        {done ? (
          <CheckIcon aria-hidden weight="bold" className="size-5" />
        ) : (
          <Icon aria-hidden weight="duotone" className="size-5" />
        )}
      </span>
      <div className="min-w-0 flex-1 pt-1.5">
        <p className="font-medium">{title}</p>
        {(status || description) && (
          <p className="text-muted-foreground max-w-prose text-sm text-pretty">
            {t(status ?? (description as MessageKey))}
          </p>
        )}
        {!status && item.step === "mentor_profile" && item.actions.includes("decline") && (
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
      {status && (
        <Button
          type="button"
          variant="outline"
          size="sm"
          className="mt-1 shrink-0"
          aria-label={t(readOnly ? "onboardingReviewStep" : "onboardingEditStep", { step: title })}
          onClick={onOpen}
        >
          {t(readOnly ? "onboardingReview" : "edit")}
        </Button>
      )}
    </li>
  );
}
