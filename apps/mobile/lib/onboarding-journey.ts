import type {
  OnboardingAction,
  OnboardingStep,
  ResolvedOnboardingStep,
} from "@hackos/shared/onboarding";
import { apiFetch } from "./api";
import { fetchNetworkingProfile, type NetworkingProfile } from "./networking-profile";
import { type DeviceStep, readDeviceSteps } from "./onboarding-device";
import { dietaryDraftFromMe, isDietaryAnswered, isScannerPath } from "./profile-tasks";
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
 * The steps the app walks, in order. Identity and the share card are finished on the web
 * (they need the full form and the image renderer); they stay open there. The dietary review
 * exists only here.
 */
export const JOURNEY_STEPS = [
  "dietary",
  "dietary_review",
  "networking",
  "mentor_profile",
  "rsvp",
  "notifications",
] as const satisfies readonly (OnboardingStep | DeviceStep)[];
export type JourneyStep = (typeof JOURNEY_STEPS)[number];

export const readOnboarding = (signal?: AbortSignal) =>
  apiFetch<OnboardingJourney>("/api/me/onboarding", { signal });

export const decideStep = (step: OnboardingStep, action: OnboardingAction, deferUntil?: string) =>
  apiFetch<unknown>(`/api/me/onboarding/${step}`, {
    method: "PUT",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ action, ...(deferUntil ? { deferUntil } : {}) }),
  });

/** What this phone and the public profile add to the server's journey. */
export interface LocalOnboarding {
  answered: readonly DeviceStep[];
  /** Null when it could not be read: the server's own status then decides. */
  profile: Pick<
    NetworkingProfile,
    "directoryVisible" | "consentedAt" | "onboardingCompletedAt"
  > | null;
}

export async function readLocalOnboarding(userId: number): Promise<LocalOnboarding> {
  const [answered, profile] = await Promise.all([
    readDeviceSteps(userId),
    fetchNetworkingProfile().catch(() => null),
  ]);
  return { answered, profile };
}

type JourneyMe = Pick<
  Me,
  "dietaryLocked" | "dietaryConfirmedAt" | "foodIntolerances" | "foodIntoleranceNotes"
>;

/**
 * What the person is still owed. Server steps awaiting an answer, except that:
 * - the public profile is asked about until they share it or turn it down (here or on the
 *   web: declined, hidden on purpose, or shared once and switched off), whatever else is done;
 * - dietary data answered elsewhere is shown back once on this phone;
 * - notifications are decided once per phone.
 * A step put off with Later returns once its date passes. Dietary data the person can no
 * longer change is not asked for.
 */
export function journeySteps(
  journey: OnboardingJourney | null,
  me: JourneyMe | null,
  local: LocalOnboarding | null,
): JourneyStep[] {
  if (!journey || !me || !local) return [];
  const status = (name: OnboardingStep) => journey.steps.find((item) => item.step === name)?.status;
  const { profile } = local;
  const owed: Record<JourneyStep, boolean> = {
    dietary: status("dietary") === "pending" && !me.dietaryLocked,
    dietary_review:
      status("dietary") !== "pending" &&
      !local.answered.includes("dietary_review") &&
      isDietaryAnswered(dietaryDraftFromMe(me as Me)),
    networking: profile
      ? status("networking") !== undefined &&
        status("networking") !== "declined" &&
        status("networking") !== "deferred" &&
        !profile.directoryVisible &&
        !profile.consentedAt &&
        !profile.onboardingCompletedAt
      : status("networking") === "pending",
    mentor_profile: status("mentor_profile") === "pending",
    rsvp: status("rsvp") === "pending",
    notifications: !local.answered.includes("notifications"),
  };
  return JOURNEY_STEPS.filter((step) => owed[step]);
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
