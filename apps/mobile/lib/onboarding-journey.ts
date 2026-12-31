import type {
  OnboardingAction,
  OnboardingStep,
  ResolvedOnboardingStep,
} from "@hackos/shared/onboarding";
import { apiFetch } from "./api";
import { dietaryDraftFromMe, isDietaryAnswered } from "./dietary";
import { jsonBody } from "./json-body";
import { openedAtDestination } from "./launch-destination";
import { fetchNetworkingProfile, type NetworkingProfile } from "./networking-profile";
import { NOTIFICATION_ONBOARDING_PATH } from "./notification-onboarding";
import { type DeviceStep, readDeviceSteps } from "./onboarding-device";
import { isScannerPath } from "./scanner-path";
import { registerSignOutListener } from "./sign-out-events";
import type { Me } from "./types";

/** GET /api/me/onboarding: the server resolves every step; the app never re-derives a status. */
export interface OnboardingJourney {
  eventKey: string;
  revision: number;
  steps: ResolvedOnboardingStep[];
  /** H73: the current-edition companies the person represents, by name; absent on older servers. */
  companies?: OnboardingCompany[];
}

export interface OnboardingCompany {
  id: number;
  name: string;
}

export const ONBOARDING_PATH = "/onboarding";

/**
 * The steps the app walks, in order. Identity and the share card are finished on the web
 * (they need the full form and the image renderer); they stay open there. The dietary review
 * exists only here. "both" asks about the public and the support profile together while neither
 * is answered (H55, H61).
 */
export const JOURNEY_STEPS = [
  "dietary",
  "dietary_review",
  "both",
  "networking",
  "mentor_profile",
  "rsvp",
  "notifications",
] as const satisfies readonly (OnboardingStep | DeviceStep | "both")[];
export type JourneyStep = (typeof JOURNEY_STEPS)[number];

export const readOnboarding = (signal?: AbortSignal) =>
  apiFetch<OnboardingJourney>("/api/me/onboarding", { signal });

export const decideStep = (step: OnboardingStep, action: OnboardingAction) =>
  apiFetch<unknown>(`/api/me/onboarding/${step}`, {
    method: "PUT",
    ...jsonBody({ action }),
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
 * What the person is still owed. Server steps awaiting an answer, those put off with Later
 * included (they return on the next opening), except that:
 * - the public profile is asked about until they share it or turn it down (here or on the
 *   web: declined, hidden on purpose, or shared once and switched off), whatever else is done;
 * - dietary data from an earlier edition is shown back once on this phone, while it can change;
 * - notifications are decided once per phone.
 * Dietary data the person can no longer change is not asked for.
 */
export function journeySteps(
  journey: OnboardingJourney | null,
  me: JourneyMe | null,
  local: LocalOnboarding | null,
): JourneyStep[] {
  if (!journey || !me || !local) return [];
  const open = (name: OnboardingStep) => {
    const status = journey.steps.find((item) => item.step === name)?.status;
    return status === "pending" || status === "deferred";
  };
  const { profile } = local;
  const networking =
    open("networking") &&
    !(profile?.directoryVisible || profile?.consentedAt || profile?.onboardingCompletedAt);
  const mentoring = open("mentor_profile");
  const both = networking && mentoring;
  const owed: Record<JourneyStep, boolean> = {
    dietary: open("dietary") && !me.dietaryLocked,
    dietary_review:
      !open("dietary") &&
      !me.dietaryLocked &&
      !journey.steps.some((item) => item.step === "dietary" && item.decided) &&
      !local.answered.includes("dietary_review") &&
      isDietaryAnswered(dietaryDraftFromMe(me as Me)),
    both,
    networking: networking && !both,
    mentor_profile: mentoring && !both,
    rsvp: open("rsvp"),
    // Asked on each phone, also when answered elsewhere, but only where the edition has the step.
    notifications:
      journey.steps.some((item) => item.step === "notifications") &&
      !local.answered.includes("notifications"),
  };
  return JOURNEY_STEPS.filter((step) => owed[step]);
}

/**
 * Offered at most once per signed-in account while the app process lives: leaving it, or
 * putting a step off, lasts until the app is opened from scratch again.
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

/** Account's own pages for what the journey asks: whoever opens one is already answering. */
export const isAnswerPath = (pathname: string) =>
  pathname === "/others/rsvps" || pathname === "/others/dietary";

export function shouldPresentOnboarding({
  me,
  offline,
  navigationReady,
  sessionPending,
  foreground,
  pathname,
  steps,
}: {
  me: Me | null;
  offline: boolean;
  navigationReady: boolean;
  sessionPending: boolean;
  /** The system may start the app unseen (a push, a background refresh): that is no opening. */
  foreground: boolean;
  pathname: string;
  steps: readonly JourneyStep[];
}): boolean {
  if (!me || offline || !navigationReady || sessionPending || !foreground) return false;
  if (!me.hasEventAccess || me.accountState !== "active" || steps.length === 0) return false;
  if (handledUserIds.has(me.id) || openedAtDestination()) return false;
  if ([ONBOARDING_PATH, NOTIFICATION_ONBOARDING_PATH, "/"].includes(pathname)) return false;
  return !isScannerPath(pathname) && !isAnswerPath(pathname);
}

/**
 * Whether the person reads the participant wording (wristband scans, project, studies).
 * Unknown attendance keeps it: applicants are participants-to-be.
 */
export function attendsAsParticipant(me: Pick<Me, "attendanceKind"> | null): boolean {
  const kind = me?.attendanceKind ?? null;
  return kind === null || kind === "participant";
}
