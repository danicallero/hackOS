import type {
  OnboardingAction,
  OnboardingStep,
  ResolvedOnboardingStep,
} from "@hackos/shared/onboarding";
import { apiFetch } from "./api";
import { isScannerPath } from "./profile-tasks";
import { registerSignOutListener } from "./sign-out-events";
import type { Me } from "./types";

/** GET /api/me/onboarding: the server resolves every step; the app never re-derives a status. */
export interface OnboardingJourney {
  eventKey: string;
  revision: number;
  steps: ResolvedOnboardingStep[];
}

export const ONBOARDING_PATH = "/onboarding";

/**
 * The steps the app walks. Identity and the share card are finished on the web
 * (they need the full form and the image renderer); they stay open there.
 */
export const JOURNEY_STEPS = [
  "dietary",
  "networking",
  "mentor_profile",
  "rsvp",
  "notifications",
] as const satisfies readonly OnboardingStep[];
export type JourneyStep = (typeof JOURNEY_STEPS)[number];

export const readOnboarding = (signal?: AbortSignal) =>
  apiFetch<OnboardingJourney>("/api/me/onboarding", { signal });

export const decideStep = (step: OnboardingStep, action: OnboardingAction, deferUntil?: string) =>
  apiFetch<unknown>(`/api/me/onboarding/${step}`, {
    method: "PUT",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ action, ...(deferUntil ? { deferUntil } : {}) }),
  });

/**
 * What the person is still owed, in server order: only steps awaiting an answer.
 * Completed steps (on any device) and steps they skipped or declined never come
 * back; a step put off with Later returns once its date passes (the server flips
 * it to pending). Dietary data the person can no longer change is not asked for.
 */
export function journeySteps(
  journey: OnboardingJourney | null,
  me: Pick<Me, "dietaryLocked"> | null,
): JourneyStep[] {
  if (!journey || !me) return [];
  return journey.steps.flatMap((item) => {
    const step = item.step as JourneyStep;
    if (item.status !== "pending" || !JOURNEY_STEPS.includes(step)) return [];
    return step === "dietary" && me.dietaryLocked ? [] : [step];
  });
}

/** Tomorrow's morning: a "later" answer returns the next day. */
export function deferUntilTomorrow(now: Date = new Date()): string {
  const next = new Date(now);
  next.setDate(next.getDate() + 1);
  next.setHours(9, 0, 0, 0);
  return next.toISOString();
}

/**
 * Offered at most once per signed-in account while the app process lives;
 * leaving it is an in-memory deferral, so it returns after a restart while steps
 * are still open.
 */
const handledUserIds = new Set<number>();
registerSignOutListener(() => handledUserIds.clear());

export function markOnboardingHandled(userId: number): void {
  handledUserIds.add(userId);
}

/** Test seam: forget deferrals as a process restart would. */
export function resetOnboardingHandled(): void {
  handledUserIds.clear();
}

export function shouldPresentOnboarding({
  me,
  offline,
  navigationReady,
  sessionPending,
  pathname,
  steps,
}: {
  me: Me | null;
  offline: boolean;
  navigationReady: boolean;
  sessionPending: boolean;
  pathname: string;
  steps: readonly JourneyStep[];
}): boolean {
  if (!me || offline || !navigationReady || sessionPending) return false;
  if (!me.hasEventAccess || me.accountState !== "active" || steps.length === 0) return false;
  if (handledUserIds.has(me.id)) return false;
  if (pathname === "/" || pathname === ONBOARDING_PATH) return false;
  return !isScannerPath(pathname);
}
