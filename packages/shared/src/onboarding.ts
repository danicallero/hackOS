import { CAPABILITIES } from "@hackos/shared/capabilities";

/** HackUDC 2027 onboarding: event-scoped attendance and resumable steps. */
export const MENTOR_PROFILE_CAPABILITY = CAPABILITIES.HELPDESK_OFFER;
export const ATTENDANCE_KINDS = ["participant", "mentor", "sponsor", "staff"] as const;
export type AttendanceKind = (typeof ATTENDANCE_KINDS)[number];
export const ONBOARDING_STEPS = [
  "welcome",
  "profile",
  "dietary",
  "networking",
  "mentor_profile",
  "rsvp",
  "notifications",
  "share",
  "completion",
] as const;
export type OnboardingStep = (typeof ONBOARDING_STEPS)[number];
export type OnboardingStatus = "completed" | "skipped" | "deferred" | "declined";
export type OnboardingAction = "complete" | "skip" | "defer" | "decline";
/** H61: who may turn mentoring down unless configured otherwise; accepted mentors may not. */
export const DEFAULT_MENTOR_OPT_OUT_KINDS: readonly AttendanceKind[] = [
  "participant",
  "sponsor",
  "staff",
];
export const ONBOARDING_PROFILE_FIELDS = [
  "name",
  "surname",
  "phone",
  "language",
  "shirtSize",
  "dietary",
  "photo",
] as const;
export type OnboardingStepConfig = {
  enabled: boolean;
  required: boolean;
  kinds: AttendanceKind[];
  reaskOnChange: boolean;
};
export type OnboardingConfig = Partial<Record<OnboardingStep, Partial<OnboardingStepConfig>>> & {
  brand?: { logoUrl?: string; accentColor?: string };
  welcome?: Partial<OnboardingStepConfig> & {
    message?: Partial<Record<"es" | "gl" | "en", string>>;
  };
  mentor_profile?: Partial<OnboardingStepConfig> & { optOutKinds?: AttendanceKind[] };
  profile?: Partial<OnboardingStepConfig> & {
    fields?: (typeof ONBOARDING_PROFILE_FIELDS)[number][];
  };
};
export type OnboardingState = {
  step: OnboardingStep;
  status: OnboardingStatus;
  deferredUntil: string | null;
  configRevision: number;
};
export type OnboardingFacts = {
  attendanceKind: AttendanceKind | null;
  mentorEligible: boolean;
  openRsvps: boolean;
  complete: Partial<Record<OnboardingStep, boolean>>;
};
export type ResolvedOnboardingStep = {
  step: OnboardingStep;
  status: OnboardingStatus | "pending";
  required: boolean;
  deferredUntil: string | null;
  actions: OnboardingAction[];
};

const DEFAULTS: Record<OnboardingStep, OnboardingStepConfig> = {
  welcome: { enabled: true, required: false, kinds: [...ATTENDANCE_KINDS], reaskOnChange: false },
  profile: { enabled: true, required: true, kinds: [...ATTENDANCE_KINDS], reaskOnChange: false },
  dietary: { enabled: true, required: false, kinds: [...ATTENDANCE_KINDS], reaskOnChange: false },
  networking: {
    enabled: true,
    required: false,
    kinds: [...ATTENDANCE_KINDS],
    reaskOnChange: false,
  },
  mentor_profile: {
    enabled: true,
    required: false,
    kinds: [...ATTENDANCE_KINDS],
    reaskOnChange: false,
  },
  rsvp: { enabled: true, required: false, kinds: [...ATTENDANCE_KINDS], reaskOnChange: false },
  notifications: {
    enabled: true,
    required: false,
    kinds: [...ATTENDANCE_KINDS],
    reaskOnChange: false,
  },
  share: { enabled: true, required: false, kinds: [...ATTENDANCE_KINDS], reaskOnChange: false },
  completion: {
    enabled: true,
    required: false,
    kinds: [...ATTENDANCE_KINDS],
    reaskOnChange: false,
  },
};

export function canOptOutOfMentoring(
  config: OnboardingConfig,
  kind: AttendanceKind | null,
): boolean {
  const allowed = config.mentor_profile?.optOutKinds ?? DEFAULT_MENTOR_OPT_OUT_KINDS;
  return kind === null || allowed.includes(kind);
}

export function resolveOnboarding(
  config: OnboardingConfig,
  revision: number,
  states: OnboardingState[],
  facts: OnboardingFacts,
  now: Date = new Date(),
): ResolvedOnboardingStep[] {
  const byStep = new Map(states.map((state) => [state.step, state]));
  return ONBOARDING_STEPS.flatMap((step) => {
    const settings = { ...DEFAULTS[step], ...config[step] };
    // Networking consent and mentoring are always a choice; configuration cannot make them mandatory.
    if (step === "networking" || step === "mentor_profile") settings.required = false;
    if (!settings.enabled) return [];
    if (step === "mentor_profile") {
      // Helper eligibility is capability-only, including wildcard holders.
      if (!facts.mentorEligible) return [];
    } else if (!facts.attendanceKind || !settings.kinds.includes(facts.attendanceKind)) {
      return [];
    }
    if (step === "rsvp" && !facts.openRsvps) return [];
    const state = byStep.get(step);
    const changed = Boolean(state && state.configRevision < revision);
    const optOut =
      !settings.required &&
      (step !== "mentor_profile" || canOptOutOfMentoring(config, facts.attendanceKind));
    const refusedOptOut =
      step === "mentor_profile" &&
      !optOut &&
      (state?.status === "skipped" || state?.status === "declined") &&
      facts.complete[step] !== true;
    const pending =
      refusedOptOut ||
      (!state && facts.complete[step] !== true) ||
      (state?.status === "deferred" &&
        state?.deferredUntil !== null &&
        new Date(state?.deferredUntil ?? 0) <= now) ||
      (state?.status === "skipped" && changed) ||
      (state?.status === "declined" && settings.required && settings.reaskOnChange && changed) ||
      (state?.status === "completed" &&
        (facts.complete[step] === false || (settings.reaskOnChange && changed)));
    return [
      {
        step,
        status: pending ? ("pending" as const) : (state?.status ?? "completed"),
        required: settings.required,
        deferredUntil: pending ? null : (state?.deferredUntil ?? null),
        actions:
          pending || state?.status === "deferred"
            ? (["complete", "defer", ...(optOut ? ["skip", "decline"] : [])] as OnboardingAction[])
            : [],
      },
    ];
  });
}
