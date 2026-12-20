import type {
  OnboardingAction,
  OnboardingStep,
  ResolvedOnboardingStep,
} from "@hackos/shared/onboarding";
import { api } from "./api";
import { withReturnPath } from "./return-path";
import { writeServerState } from "./server-state";
import type { Me } from "./types";

/** GET /api/me/onboarding. The server resolves every step; the client never re-derives status. */
export interface OnboardingState {
  eventKey: string;
  revision: number;
  steps: ResolvedOnboardingStep[];
  /** The organizer's localized welcome text, when the API serves it to attendees. */
  welcomeMessage?: Partial<Record<"es" | "gl" | "en", string>> | null;
  /** The companies the person represents in this edition, by name (H73). */
  companies?: { id: number; name: string }[];
}

export const ONBOARDING_PATH = "/onboarding";
/** The signed-in home (nav "Inicio"); `/` is the public landing page. */
export const APP_HOME_PATH = "/event";

export const readOnboarding = async (signal?: AbortSignal): Promise<OnboardingState> => {
  const state = await api.get<OnboardingState>("/api/me/onboarding", { signal });
  // An unexpected body (no journey) reads as an empty one rather than crashing the shell.
  return { ...state, steps: Array.isArray(state?.steps) ? state.steps : [] };
};

export const decideStep = (step: OnboardingStep, action: OnboardingAction) =>
  api.put<OnboardingState | undefined>(`/api/me/onboarding/${step}`, { action });

/** Steps still waiting for an answer, in server order. */
export function pendingSteps(state: OnboardingState | null): ResolvedOnboardingStep[] {
  return state?.steps.filter((step) => step.status === "pending") ?? [];
}

/** Whether to offer the journey; what was put off with Later counts again at the next sign-in. */
export function hasPendingOnboarding(state: OnboardingState | null): boolean {
  return pendingSteps(state).length > 0 || openSteps(state).length > 0;
}

/**
 * Details given elsewhere (usually the invite form) that the journey reads back once.
 * They never open the journey or its banner on their own.
 */
export function needsReview(step: ResolvedOnboardingStep): boolean {
  return (
    (step.step === "profile" || step.step === "dietary") &&
    step.status === "completed" &&
    step.decided === false
  );
}

/**
 * Where the journey goes from `from` (from the start without it): the next step to answer
 * or read back, then an earlier one, then what was put off further on, then the end.
 */
export function nextStep(
  state: OnboardingState,
  from?: OnboardingStep,
): ResolvedOnboardingStep | null {
  const index = state.steps.findIndex((step) => step.step === from);
  const after = state.steps.slice(index + 1);
  const waits = (step: ResolvedOnboardingStep) =>
    step.step !== "completion" && (step.status === "pending" || needsReview(step));
  return (
    after.find(waits) ??
    state.steps.find(waits) ??
    after.find((step) => step.status === "deferred") ??
    state.steps.find((step) => step.step === "completion") ??
    null
  );
}

/** The step to show: the requested one when it exists, otherwise the next one to answer. */
export function currentStep(
  state: OnboardingState,
  requested: string | null,
): ResolvedOnboardingStep | null {
  return (
    state.steps.find((step) => step.step === requested) ??
    nextStep(state) ??
    state.steps[state.steps.length - 1] ??
    null
  );
}

/** The steps that are real questions; the welcome and the completion frame them. */
export function questionSteps(state: OnboardingState): ResolvedOnboardingStep[] {
  return state.steps.filter((step) => step.step !== "welcome" && step.step !== "completion");
}

const SESSION_FLAG = "hackos.onboardingOffered.";

/** The app offers the flow on the first page of each sign-in session, never as a gate. */
export function wasOnboardingOffered(userId: number): boolean {
  try {
    return window.sessionStorage.getItem(`${SESSION_FLAG}${userId}`) === "1";
  } catch {
    return false;
  }
}

/** A new sign-in or sign-out starts a new offer: it opens again on the next entry. */
export function resetOnboardingOffered(): void {
  try {
    for (const key of Object.keys(window.sessionStorage))
      if (key.startsWith(SESSION_FLAG)) window.sessionStorage.removeItem(key);
  } catch {
    /* Without storage the flow is simply offered on every load. */
  }
}

/** Steps the person still owes an answer to: pending, or put off with Later. Skipped and declined are choices. */
/** Steps the end screen offers to finish: not answered yet, put off or skipped. */
export function stillOpen(state: OnboardingState): ResolvedOnboardingStep[] {
  return state.steps.filter(
    (step) =>
      step.step !== "completion" &&
      step.step !== "welcome" &&
      (step.status === "pending" || step.status === "deferred" || step.status === "skipped"),
  );
}

export function openSteps(state: OnboardingState | null): ResolvedOnboardingStep[] {
  return (
    state?.steps.filter(
      (step) =>
        step.step !== "completion" && (step.status === "pending" || step.status === "deferred"),
    ) ?? []
  );
}

export function markOnboardingOffered(userId: number): void {
  try {
    window.sessionStorage.setItem(`${SESSION_FLAG}${userId}`, "1");
  } catch {
    /* The flow is optional; without storage it is offered again on the next load. */
  }
}

/**
 * The journey as this person can act on it. Data they can no longer change (H7) is never
 * owed, only read back; the welcome step only exists when the organizer wrote a message.
 */
export function forPerson(
  state: OnboardingState,
  me: Pick<Me, "profileLocked" | "dietaryLocked">,
): OnboardingState {
  const locked = new Set<OnboardingStep>();
  if (me.profileLocked) locked.add("profile");
  if (me.dietaryLocked) locked.add("dietary");
  const welcome = state.welcomeMessage;
  const welcomes = Boolean(welcome && Object.values(welcome).some(Boolean));
  return {
    ...state,
    steps: state.steps
      .filter((step) => step.step !== "welcome" || welcomes)
      .map((step) =>
        locked.has(step.step) && (step.status === "pending" || step.status === "deferred")
          ? { ...step, status: "completed", decided: false, actions: [] }
          : step,
      ),
  };
}

/**
 * H15: a confirmed place unlocks the journey (profile, share card), so it is
 * offered right away rather than at the next sign-in. Returns where to go when
 * steps are open (Later comes back to `returnTo`), otherwise null. Also
 * refreshes the cached journey the shell banner reads. A failed read is null:
 * the offer is never a gate.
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

/**
 * Whether the person reads the journey's participant wording (wristband scans,
 * project, studies). Unknown attendance keeps it: applicants are participants-to-be.
 */
export function attendsAsParticipant(me: Pick<Me, "attendanceKind"> | null): boolean {
  const kind = me?.attendanceKind ?? null;
  return kind === null || kind === "participant";
}

/**
 * Where a sponsor representative's own work continues after the journey (H73):
 * their company's page, or the company list when they represent several.
 */
export function companyHome(
  me: Pick<Me, "isSponsorRep" | "soleSponsorEnterpriseId"> | null,
  companies: readonly { id: number; name: string }[] = [],
): { href: string; name?: string } | null {
  if (!me?.isSponsorRep) return null;
  if (me.soleSponsorEnterpriseId !== null) {
    const name = companies.find((company) => company.id === me.soleSponsorEnterpriseId)?.name;
    return { href: `/enterprises/${me.soleSponsorEnterpriseId}`, name };
  }
  return { href: "/enterprises" };
}
