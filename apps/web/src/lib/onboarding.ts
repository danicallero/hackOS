import { BOTH_PARTS, guidePath, MENTOR_PARTS, SHARE_PARTS } from "@hackos/shared/guided-profile";
import type {
  OnboardingAction,
  OnboardingStep,
  ResolvedOnboardingStep,
} from "@hackos/shared/onboarding";
import { api } from "./api";
import { withReturnPath } from "./return-path";
import { writeServerState } from "./server-state";
import { sponsorLogisticsHref } from "./sponsor-logistics";
import type { Me } from "./types";

/** The journey asks about both profiles at once while neither is answered. */
export type JourneyStepId = OnboardingStep | "both";

export interface JourneyStep extends Omit<ResolvedOnboardingStep, "step"> {
  step: JourneyStepId;
  /** H7: the person can no longer change what the step asks. */
  locked?: boolean;
}

/** The server resolves every step; the client never re-derives status. */
export interface OnboardingState {
  eventKey: string;
  revision: number;
  steps: JourneyStep[];
  welcomeMessage?: Partial<Record<"es" | "gl" | "en", string>> | null;
  /** H73 */
  companies?: { id: number; name: string }[];
}

export const ONBOARDING_PATH = "/onboarding";
/** `/` is the public landing page, so the signed-in home is elsewhere. */
export const APP_HOME_PATH = "/event";

export const readOnboarding = async (signal?: AbortSignal): Promise<OnboardingState> => {
  const state = await api.get<OnboardingState>("/api/me/onboarding", { signal });
  // A body without a journey must not crash the shell.
  return { ...state, steps: Array.isArray(state?.steps) ? state.steps : [] };
};

export const decideStep = (step: OnboardingStep, action: OnboardingAction) =>
  api.put<OnboardingState | undefined>(`/api/me/onboarding/${step}`, { action });

/** H59: the image to post is offered on the last page, unless the event requires it. */
const offeredAtTheEnd = (step: JourneyStep) => step.step === "share" && !step.required;

export function pendingSteps(state: OnboardingState | null): JourneyStep[] {
  return state?.steps.filter((step) => step.status === "pending" && !offeredAtTheEnd(step)) ?? [];
}

/** Whether the person can still make the image, asked for or only offered. */
export const offersShare = (state: OnboardingState): boolean =>
  state.steps.some(
    ({ step, status }) => step === "share" && (status === "pending" || status === "deferred"),
  );

/** What was put off with Later counts again at the next sign-in. */
export function hasPendingOnboarding(state: OnboardingState | null): boolean {
  return pendingSteps(state).length > 0 || openSteps(state).length > 0;
}

/** Details from another edition or form: read back once if they can still change, never opening the journey. */
export function needsReview(step: JourneyStep): boolean {
  return (
    !step.locked &&
    (step.step === "profile" || step.step === "dietary") &&
    step.status === "completed" &&
    step.decided === false
  );
}

/** Order: next to answer or read back, then an earlier one, then deferred further on. */
export function nextStep(state: OnboardingState, from?: JourneyStepId): JourneyStep | null {
  const steps = state.steps.filter((step) => !offeredAtTheEnd(step));
  const index = steps.findIndex((step) => step.step === from);
  const after = steps.slice(index + 1);
  const waits = (step: JourneyStep) =>
    step.step !== "completion" && (step.status === "pending" || needsReview(step));
  return (
    after.find(waits) ??
    steps.find(waits) ??
    after.find((step) => step.status === "deferred") ??
    state.steps.find((step) => step.step === "completion") ??
    null
  );
}

export function currentStep(state: OnboardingState, requested: string | null): JourneyStep | null {
  return (
    state.steps.find((step) => step.step === requested) ??
    // The two profiles are one step until they are answered, and links name each of them.
    (requested && PROFILE_STEPS.has(requested)
      ? state.steps.find(({ step }) => PROFILE_STEPS.has(step))
      : undefined) ??
    nextStep(state) ??
    state.steps[state.steps.length - 1] ??
    null
  );
}

export function questionSteps(state: OnboardingState): JourneyStep[] {
  return state.steps.filter(
    (step) => step.step !== "welcome" && step.step !== "completion" && !offeredAtTheEnd(step),
  );
}

const PROFILE_STEPS: ReadonlySet<string> = new Set(["networking", "mentor_profile", "both"]);

/** H55, H61: asks about the public and the support profile together while neither is answered. */
export function joinProfiles(state: OnboardingState): OnboardingState {
  const open = (name: OnboardingStep) =>
    state.steps.find(
      ({ step, status }) => step === name && (status === "pending" || status === "deferred"),
    );
  const networking = open("networking");
  const mentor = open("mentor_profile");
  if (!networking || !mentor) return state;
  const both: JourneyStep = {
    ...networking,
    step: "both",
    status: mentor.status === "pending" ? "pending" : networking.status,
  };
  return {
    ...state,
    steps: state.steps.flatMap((step) =>
      step === mentor ? [] : [step === networking ? both : step],
    ),
  };
}

/** H55, H61: the ways through the steps that have several pages. */
const GUIDES: Partial<Record<JourneyStepId, readonly (readonly string[])[]>> = {
  networking: [SHARE_PARTS],
  mentor_profile: [MENTOR_PARTS],
  both: [SHARE_PARTS, BOTH_PARTS],
};

/** The pages of the way that `part` belongs to. */
export function guideParts(step: JourneyStepId, part: string | null = null) {
  const paths = GUIDES[step];
  return paths ? guidePath(paths, part) : null;
}

const placeKey = (userId: number, step: JourneyStepId) => `hackos.onboardingPage.${userId}.${step}`;

/** The page a step was left on, kept in this browser until it is answered. */
export function guidePlace(userId: number, step: JourneyStepId): string | null {
  try {
    const kept = window.localStorage.getItem(placeKey(userId, step));
    return kept && guideParts(step, kept)?.includes(kept) ? kept : null;
  } catch {
    return null;
  }
}

export function keepGuidePlace(userId: number, step: JourneyStepId, part: string | null): void {
  try {
    if (part) window.localStorage.setItem(placeKey(userId, step), part);
    else window.localStorage.removeItem(placeKey(userId, step));
  } catch {
    /* Storage unavailable: the step starts again from its first page. */
  }
}

const SESSION_FLAG = "hackos.onboardingOffered.";
/** Answers typed in this tab and not saved yet (`useGuidedProfile`). */
export const GUIDE_ANSWERS_PREFIX = "hackos.onboardingAnswers.";

/** Offered once per sign-in session, never as a gate. */
export function wasOnboardingOffered(userId: number): boolean {
  try {
    return window.sessionStorage.getItem(`${SESSION_FLAG}${userId}`) === "1";
  } catch {
    return false;
  }
}

export function resetOnboardingOffered(): void {
  try {
    for (const key of Object.keys(window.sessionStorage))
      if (key.startsWith(SESSION_FLAG) || key.startsWith(GUIDE_ANSWERS_PREFIX))
        window.sessionStorage.removeItem(key);
  } catch {
    /* Storage unavailable: the flow is offered on every load. */
  }
}

/** Skipped and declined are choices, so they are not offered again. */
export function stillOpen(state: OnboardingState): JourneyStep[] {
  return state.steps.filter(
    (step) =>
      step.step !== "completion" &&
      step.step !== "welcome" &&
      !offeredAtTheEnd(step) &&
      (step.status === "pending" || step.status === "deferred" || step.status === "skipped"),
  );
}

export function openSteps(state: OnboardingState | null): JourneyStep[] {
  return (
    state?.steps.filter(
      (step) =>
        step.step !== "completion" &&
        !offeredAtTheEnd(step) &&
        (step.status === "pending" || step.status === "deferred"),
    ) ?? []
  );
}

export function markOnboardingOffered(userId: number): void {
  try {
    window.sessionStorage.setItem(`${SESSION_FLAG}${userId}`, "1");
  } catch {
    /* Storage unavailable: the flow is offered again on the next load. */
  }
}

/** Data the person can no longer change (H7) is neither owed nor read back. */
export function forPerson(
  state: OnboardingState,
  me: Pick<Me, "profileLocked" | "dietaryLocked">,
): OnboardingState {
  const locked = new Set<JourneyStepId>();
  if (me.profileLocked) locked.add("profile");
  if (me.dietaryLocked) locked.add("dietary");
  const welcome = state.welcomeMessage;
  const welcomes = Boolean(welcome && Object.values(welcome).some(Boolean));
  return {
    ...state,
    steps: state.steps
      .filter((step) => step.step !== "welcome" || welcomes)
      .map((step) => {
        if (!locked.has(step.step)) return step;
        return step.status === "pending" || step.status === "deferred"
          ? { ...step, locked: true, status: "completed", decided: false, actions: [] }
          : { ...step, locked: true };
      }),
  };
}

/**
 * H15: offered as soon as a place is confirmed rather than at the next sign-in.
 * A failed read returns null because the offer is never a gate.
 */
export async function onboardingAfterConfirm(
  me: Pick<Me, "profileLocked" | "dietaryLocked">,
  returnTo: string,
): Promise<string | null> {
  try {
    const state = await readOnboarding();
    writeServerState(["me", "onboarding"], state);
    return hasPendingOnboarding(forPerson(state, me))
      ? withReturnPath(ONBOARDING_PATH, returnTo)
      : null;
  } catch {
    return null;
  }
}

/** H8: Sponsor is their highest visible role; an organizer who also represents a company is not one. */
export function joinsAsSponsor(me: Pick<Me, "roles"> | null): boolean {
  return me?.roles.find((role) => role.isVisible)?.seedKey === "sponsor";
}

/** Unknown attendance counts as participant: applicants are participants-to-be. */
export function attendsAsParticipant(me: Pick<Me, "attendanceKind"> | null): boolean {
  const kind = me?.attendanceKind ?? null;
  return kind === null || kind === "participant";
}

// H73
export function companyHome(
  me: Pick<Me, "isSponsorRep" | "soleSponsorEnterpriseId"> | null,
  companies: readonly { id: number; name: string }[] = [],
): { href: string; name?: string } | null {
  if (!me?.isSponsorRep) return null;
  if (me.soleSponsorEnterpriseId !== null) {
    const name = companies.find((company) => company.id === me.soleSponsorEnterpriseId)?.name;
    return { href: sponsorLogisticsHref("company"), name };
  }
  return { href: sponsorLogisticsHref("company") };
}
