"use client";

import { joinNames } from "@hackos/shared/intl";
import type { OnboardingAction, OnboardingStep } from "@hackos/shared/onboarding";
import type { Icon } from "@phosphor-icons/react";
import { BellIcon } from "@phosphor-icons/react/dist/csr/Bell";
import { CalendarCheckIcon } from "@phosphor-icons/react/dist/csr/CalendarCheck";
import { CheckIcon } from "@phosphor-icons/react/dist/csr/Check";
import { ConfettiIcon } from "@phosphor-icons/react/dist/csr/Confetti";
import { ForkKnifeIcon } from "@phosphor-icons/react/dist/csr/ForkKnife";
import { HandPalmIcon } from "@phosphor-icons/react/dist/csr/HandPalm";
import { ShareNetworkIcon } from "@phosphor-icons/react/dist/csr/ShareNetwork";
import { SparkleIcon } from "@phosphor-icons/react/dist/csr/Sparkle";
import { UserIcon } from "@phosphor-icons/react/dist/csr/User";
import { UsersIcon } from "@phosphor-icons/react/dist/csr/Users";
import { useRouter, useSearchParams } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import { LoadFailure } from "@/components/common/load-failure";
import { JourneyDock } from "@/components/journey/journey-dock";
import {
  JourneyCard,
  JourneyLoading,
  JourneyStage,
  type JourneyWash,
} from "@/components/journey/journey-stage";
import { BothProfilesStep } from "@/components/onboarding/both-profiles-step";
import { DietaryStep } from "@/components/onboarding/dietary-step";
import type { Guide } from "@/components/onboarding/guide-page";
import { MentorStep } from "@/components/onboarding/mentor-step";
import { NetworkingStep } from "@/components/onboarding/networking-step";
import {
  CompletionStep,
  LeaveContext,
  type LeaveHandle,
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
import { useServerResource } from "@/hooks/use-server-resource";
import { useAccountLinkReturn } from "@/lib/account-link";
import { ApiError } from "@/lib/api";
import { apiErrorText } from "@/lib/api-error-text";
import { type MessageKey, pickText, type Translate, useLocale } from "@/lib/i18n";
import {
  APP_HOME_PATH,
  currentStep,
  decideStep,
  forPerson,
  guideParts,
  guidePlace,
  type JourneyStep,
  type JourneyStepId,
  joinProfiles,
  joinsAsSponsor,
  keepGuidePlace,
  markOnboardingOffered,
  needsReview,
  nextStep,
  type OnboardingState,
  openSteps,
  pendingSteps,
  questionSteps,
  readOnboarding,
  stillOpen,
} from "@/lib/onboarding";
import { safeReturnPath } from "@/lib/return-path";
import { useSessionContext } from "@/lib/session";
import { toast } from "@/lib/toast";
import type { Language, Me } from "@/lib/types";

type ListedStep = OnboardingState["steps"][number];

function changesAnswer(step: ListedStep | undefined, action: OnboardingAction): boolean {
  if (!step || step.status === "pending" || step.status === "deferred") return true;
  if (step.step === "networking" && action === "decline") return true;
  return action === "complete" && (step.status !== "completed" || step.decided === false);
}

/**
 * Saving the answers can itself finish a step that was decided before (409), and its last question can
 * close meanwhile (404). Other conflicts share those codes, so the journey itself says whether
 * anything is left to record.
 */
async function decideOnce(step: OnboardingStep, action: OnboardingAction): Promise<void> {
  try {
    await decideStep(step, action);
  } catch (cause) {
    if (!(cause instanceof ApiError && (cause.status === 409 || cause.status === 404))) throw cause;
    const listed = (await readOnboarding()).steps.find((item) => item.step === step);
    if (listed && changesAnswer(listed, action)) throw cause;
  }
}

/** The page asked for, the one the step was left on, or its first; null for a step of one page. */
function pageOf(step: JourneyStepId, asked: string | null, userId: number): string | null {
  const parts = guideParts(step, asked);
  if (!parts) return null;
  return asked && parts.includes(asked) ? asked : (guidePlace(userId, step) ?? parts[0]);
}

/** Keeps `next`, where Later returns, while the page changes. */
function pageUrl(query: URLSearchParams, step: JourneyStepId, part: string | null): string {
  const target = new URLSearchParams({ step, ...(part && { part }) });
  const back = query.get("next");
  if (back) target.set("next", back);
  return `/onboarding?${target}`;
}

/** Nothing here gates event access: the journey can be left and resumed from /onboarding. */
export function OnboardingFlow() {
  const { t, language } = useLocale();
  const router = useRouter();
  const params = useSearchParams();
  useAccountLinkReturn();
  const { me, refresh } = useSessionContext();
  const leaveTo = safeReturnPath(params.get("next"), APP_HOME_PATH);
  const state = useServerResource(["me", "onboarding"], (signal) => readOnboarding(signal));
  const [busy, setBusy] = useState(false);
  const [local, setLocal] = useState<{ step: JourneyStepId; part: string | null } | null>(null);
  const leave = useRef<LeaveHandle | null>(null);
  /** Answers already stored by an attempt that then failed. */
  const recorded = useRef(new Map<OnboardingStep, OnboardingAction>());
  const heading = useRef<{ step: JourneyStepId; at: number } | null>(null);
  const [overview, setOverview] = useState<"entry" | "reopened" | null>(() =>
    params.get("step") === null ? "entry" : null,
  );

  useEffect(() => {
    if (me) markOnboardingOffered(me.id);
  }, [me]);

  const data = state.data && me ? joinProfiles(forPerson(state.data, me)) : null;
  const requested = local?.step ?? params.get("step");
  const step = data ? currentStep(data, requested) : null;
  const userId = me?.id;
  const asked = local ? local.part : params.get("part");
  const part = step && userId !== undefined ? pageOf(step.step, asked, userId) : null;
  const parts = step && guideParts(step.step, part);
  // Same notion of "open" as the banner that links here, or Continue would bounce back.
  const nothingOpen =
    data !== null && openSteps(data).length + pendingSteps(data).length === 0 && !requested;
  useEffect(() => {
    if (nothingOpen) router.replace(leaveTo);
  }, [nothingOpen, router, leaveTo]);

  /**
   * One writer for the page in the URL, guarded so an unchanged value never touches history (R003).
   * Each page is its own entry, so the browser's Back and Forward turn them. Written straight to
   * the history: a router push waits for the server, and Back meanwhile would skip a page.
   */
  const show = useCallback(
    (next: JourneyStepId, to?: string) => {
      const nextPart = userId === undefined ? null : pageOf(next, to ?? null, userId);
      setOverview(null);
      setLocal({ step: next, part: nextPart });
      const query = new URLSearchParams(window.location.search);
      if (query.get("step") === next && query.get("part") === nextPart) return;
      window.history.pushState(null, "", pageUrl(query, next, nextPart));
    },
    [userId],
  );

  // Back and Forward: the URL is what says the page again.
  useEffect(() => {
    const follow = () => {
      const query = new URLSearchParams(window.location.search);
      const target = query.get("step") as JourneyStepId | null;
      setLocal(target && { step: target, part: query.get("part") });
      setOverview(target ? null : "reopened");
    };
    window.addEventListener("popstate", follow);
    return () => window.removeEventListener("popstate", follow);
  }, []);

  // A step opened without its page gets the page it was left on, once, so a reload keeps it.
  const shownStep = step?.step;
  useEffect(() => {
    const query = new URLSearchParams(window.location.search);
    if (!shownStep || !part || query.get("step") !== shownStep) return;
    const listed = query.get("part");
    if (guideParts(shownStep, listed)?.includes(listed ?? "")) return;
    window.history.replaceState(null, "", pageUrl(query, shownStep, part));
  }, [shownStep, part]);

  /** Records a decision, then moves on: to `leaveFor` when given, else to the next open step. */
  const decide = useCallback(
    async (
      from: JourneyStepId,
      action: OnboardingAction,
      leaveFor?: string,
      mentoring: OnboardingAction = action,
    ) => {
      setBusy(true);
      try {
        const answers: [OnboardingStep, OnboardingAction][] =
          from === "both"
            ? [
                ["networking", action],
                ["mentor_profile", mentoring],
              ]
            : [[from, action]];
        for (const [name, answer] of answers) {
          const decided = state.data?.steps.find((item) => item.step === name);
          // Going through a finished step again leaves its answer alone, and a retry repeats none.
          if (!changesAnswer(decided, answer) || recorded.current.get(name) === answer) continue;
          await decideOnce(name, answer);
          recorded.current.set(name, answer);
        }
        if (action !== "defer" && userId !== undefined) keepGuidePlace(userId, from, null);
        const fresh = await readOnboarding();
        recorded.current.clear();
        state.mutate(fresh);
        void refresh();
        if (leaveFor) return router.push(leaveFor);
        const next = nextStep(joinProfiles(me ? forPerson(fresh, me) : fresh), from);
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
    [me, userId, refresh, router, show, state, t, leaveTo],
  );

  /**
   * Progress markers: edits on the shown step are validated and saved first, never
   * dropped. A form that does not validate keeps the person on the step with its
   * own errors; a saved step then continues to the marker they chose.
   */
  async function goTo(target: JourneyStepId) {
    const handle = leave.current;
    if (!handle?.dirty || target === step?.step) return show(target);
    if (handle.draft) {
      if (await handle.draft()) show(target);
      return;
    }
    heading.current = { step: target, at: Date.now() };
    handle.submit?.();
  }

  const away = () => router.push(leaveTo);
  if (state.error)
    return (
      <JourneyStage
        screen="error"
        order={-1}
        wash="talk"
        symbol={SparkleIcon}
        title={t("onboardingIntroTitle")}
      >
        <LoadFailure
          title={t("onboardingCouldNotLoad")}
          error={state.error}
          onRetry={state.reload}
        />
        <JourneyDock exits={[{ label: t("onboardingFinishLater"), onClick: away }]} />
      </JourneyStage>
    );
  if (!data || !step || nothingOpen) return <JourneyLoading />;

  const steps = questionSteps(data);
  const next = nextStep(data);
  const segments = steps.map((item) => {
    const status = statusKey(item);
    return {
      id: item.step,
      label: t(STEP_TITLES[item.step]),
      status: status ? t(status) : undefined,
      done: answered(item),
    };
  });
  // Straight to the end when it is all that is left, unless the person asked for the overview.
  const shownOverview =
    overview === "reopened" ||
    (overview === "entry" && (next?.step !== "completion" || openSteps(data).length > 0)) ||
    step.step === "welcome";
  if (shownOverview) {
    // The invitation form answers these two before anybody has been here.
    const resuming = steps.some(
      (item) => item.decided && item.step !== "profile" && item.step !== "dietary",
    );
    const done = steps.filter(answered).length;
    // An edition nobody has named yet carries its key as the name.
    const event = me?.edition?.name === me?.edition?.eventKey ? undefined : me?.edition?.name;
    const message = welcomeText(data, language);
    const joiningAs = joiningLine(me, data.companies ?? [], language, t);
    return (
      <JourneyStage
        key="journey"
        screen="overview"
        order={-1}
        wash="talk"
        symbol={SparkleIcon}
        title={
          resuming
            ? t("onboardingResumeTitle")
            : event
              ? t("onboardingWelcomeTitle", { event })
              : t("onboardingIntroTitle")
        }
        lead={
          <>
            {resuming ? (
              <p>{t("onboardingResumeSub", { done, total: steps.length })}</p>
            ) : (
              joiningAs && <p>{joiningAs}</p>
            )}
            {message && (
              <p className="text-foreground mt-4 whitespace-pre-line first:mt-0">{message}</p>
            )}
          </>
        }
        segments={resuming ? segments : undefined}
        onOpen={(target) => show(target)}
        pending={busy}
      >
        <Overview steps={steps} onOpen={(target) => show(target)} />
        <JourneyDock
          exits={[{ label: t("onboardingFinishLater"), onClick: away }]}
          primary={{
            label: t(resuming ? "onboardingContinue" : "onboardingStart"),
            onClick: () => {
              const welcome = data.steps.find((item) => item.step === "welcome");
              if (welcome?.status === "pending") void decide("welcome", "complete");
              else if (next) show(next.step);
            },
          }}
        />
      </JourneyStage>
    );
  }

  const props: StepProps = {
    allowed: step.actions,
    status: step.status,
    pending: busy,
    decide: (action, leaveFor, mentoring) => void decide(step.step, action, leaveFor, mentoring),
  };
  const lead =
    step.step === "completion" && stillOpen(data).length === 0 ? undefined : STEP_LEADS[step.step];
  const position = steps.findIndex((item) => item.step === step.step);
  const previous = position > 0 ? steps[position - 1].step : null;
  const index = parts && part ? parts.indexOf(part) : 0;
  const turnTo = (to: string) => {
    if (userId !== undefined) keepGuidePlace(userId, step.step, to);
    show(step.step, to);
  };
  const guide: Guide | null =
    parts && part
      ? {
          part,
          index,
          last: parts.length - 1,
          go: turnTo,
          next: () => turnTo(parts[Math.min(index + 1, parts.length - 1)]),
        }
      : null;
  const back = () => {
    if (parts && index > 0) turnTo(parts[index - 1]);
    else if (position < 0) show("completion");
    else if (previous) void goTo(previous);
    else setOverview("reopened");
  };
  return (
    <JourneyStage
      key="journey"
      screen={part ? `${step.step}/${part}` : step.step}
      order={(position >= 0 ? position : steps.length) + index / 10}
      wash={STEP_LOOK[step.step].wash}
      symbol={STEP_LOOK[step.step].icon}
      title={t(STEP_TITLES[step.step])}
      lead={lead && t(lead)}
      segments={segments}
      current={step.step}
      onOpen={(target) => void goTo(target)}
      onBack={step.step === "completion" ? undefined : back}
      exits={
        canPutOff(step)
          ? [{ label: t("onboardingLater"), onClick: () => void decide(step.step, "defer") }]
          : []
      }
      pending={busy}
    >
      <LeaveContext.Provider value={leave}>
        <StepBody
          step={step.step}
          props={props}
          guide={guide}
          state={data}
          onOpenStep={(target) => show(target)}
        />
      </LeaveContext.Provider>
    </JourneyStage>
  );
}

function StepBody({
  step,
  props,
  guide,
  state,
  onOpenStep,
}: {
  step: JourneyStepId;
  props: StepProps;
  guide: Guide | null;
  state: OnboardingState;
  onOpenStep: (step: JourneyStepId) => void;
}) {
  switch (step) {
    case "welcome":
      return null;
    case "profile":
      return <ProfileStep {...props} />;
    case "dietary":
      return <DietaryStep {...props} />;
    case "both":
      return guide && <BothProfilesStep {...props} guide={guide} />;
    case "networking":
      return guide && <NetworkingStep {...props} guide={guide} />;
    case "mentor_profile":
      return guide && <MentorStep {...props} guide={guide} />;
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

function joiningLine(
  me: Me | null,
  companies: readonly { name: string }[],
  language: Language,
  t: Translate,
): string | undefined {
  if (me && joinsAsSponsor(me) && companies.length > 0) {
    const names = joinNames(
      language,
      companies.map((company) => company.name),
    );
    return t("onboardingJoiningAsRep", { companies: names });
  }
  return me?.visibleRoleName ? t("onboardingJoiningAs", { role: me.visibleRoleName }) : undefined;
}

function welcomeText(state: OnboardingState, language: Language): string {
  const message = state.welcomeMessage;
  return message ? pickText({ es: "", gl: "", en: "", ...message }, language) : "";
}

/** H59: the optional image is opened on purpose from the last page, so Back is its way out. */
const canPutOff = ({ step, required, actions }: JourneyStep) =>
  step !== "welcome" &&
  step !== "completion" &&
  (step !== "share" || required) &&
  actions.includes("defer");

const STEP_LOOK: Record<JourneyStepId, { wash: JourneyWash; icon: Icon }> = {
  welcome: { wash: "talk", icon: SparkleIcon },
  profile: { wash: "activity", icon: UserIcon },
  dietary: { wash: "meal", icon: ForkKnifeIcon },
  both: { wash: "workshop", icon: UsersIcon },
  networking: { wash: "workshop", icon: UsersIcon },
  mentor_profile: { wash: "games", icon: HandPalmIcon },
  rsvp: { wash: "ceremony", icon: CalendarCheckIcon },
  notifications: { wash: "deadline", icon: BellIcon },
  share: { wash: "talk", icon: ShareNetworkIcon },
  completion: { wash: "ceremony", icon: ConfettiIcon },
};

const DONE_STATUS: Partial<Record<ListedStep["status"], MessageKey>> = {
  completed: "onboardingStatusDone",
  skipped: "onboardingStatusSkipped",
  declined: "onboardingStatusSkipped",
  deferred: "onboardingStatusDeferred",
};

/** The bar and the "N of M done" line count the same steps: answered, not put off. */
function answered(step: ListedStep): boolean {
  return statusKey(step) !== null && step.status !== "deferred";
}

/** What the person already said about a step; null while it is still to be answered or read back. */
function statusKey(step: ListedStep): MessageKey | null {
  return needsReview(step) ? null : (DONE_STATUS[step.status] ?? null);
}

/** What the event asks for and why; a finished step shows its state and can be opened again. */
function Overview({
  steps,
  onOpen,
}: {
  steps: ListedStep[];
  onOpen: (step: JourneyStepId) => void;
}) {
  const { t } = useLocale();
  const { me } = useSessionContext();
  return (
    <JourneyCard>
      <ul className="space-y-(--space-within-section)">
        {steps.map((item) => {
          const { icon: StepIcon } = STEP_LOOK[item.step];
          const description = STEP_DESCRIPTIONS[item.step];
          const status = statusKey(item);
          const title = t(STEP_TITLES[item.step]);
          const readOnly = item.step === "dietary" && me?.dietaryLocked;
          const note = status ?? description;
          return (
            <li key={item.step} className="flex gap-4">
              {item.status === "completed" && status ? (
                <CheckIcon
                  aria-hidden="true"
                  weight="bold"
                  className="journey-hue mt-0.5 size-6 shrink-0"
                />
              ) : (
                <StepIcon aria-hidden="true" className="journey-hue mt-0.5 size-6 shrink-0" />
              )}
              <div className="min-w-0 flex-1">
                <p className="type-section-title">{title}</p>
                {note && <p className="text-muted-foreground text-pretty">{t(note)}</p>}
              </div>
              {status && (
                <Button
                  type="button"
                  variant="outline"
                  className="touch-target mt-1 shrink-0"
                  onClick={() => onOpen(item.step)}
                >
                  {t(readOnly ? "onboardingReview" : "edit")}
                  <span className="sr-only"> {title}</span>
                </Button>
              )}
            </li>
          );
        })}
      </ul>
    </JourneyCard>
  );
}
