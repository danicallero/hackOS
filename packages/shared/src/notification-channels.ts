/**
 * Which channels reach a person (H51, H52). Email is an opt-in for the
 * high-volume categories below: by default it only goes to people with no
 * mobile device registered, who would otherwise have no way to be reached
 * outside the web app. A registered device replaces it with push unless the
 * person chose email. The API (`resolveChannels`) and both clients share this
 * rule so what a screen shows is what gets sent.
 */

export type NotificationChannel = "in_app" | "email" | "push";

export const QUEUE_CATEGORY = "queue";
export const REMINDER_CATEGORY = "schedule";
export const CHALLENGE_CATEGORY = "challenge";
/** Email only, and only for people who turned it on: no other default applies (H51, #1420). */
export const PROMOTIONAL_CATEGORY = "promotional";

/** For whoever can send campaigns (#1420) and the representatives of a company (#2207). */
export const CAMPAIGNS_CATEGORY = "campaigns";

const EVERY_CHANNEL: readonly NotificationChannel[] = ["in_app", "email", "push"];

/**
 * H51: what a person may switch off, in the order the settings list it, and what each one is sent
 * through. `queue` is mandatory; `queue.staff` and `promotional` have one channel and rules of
 * their own.
 */
export const OPTIONAL_CATEGORIES = {
  announcements: EVERY_CHANNEL,
  application: EVERY_CHANNEL,
  project: EVERY_CHANNEL,
  [REMINDER_CATEGORY]: EVERY_CHANNEL,
  [CHALLENGE_CATEGORY]: EVERY_CHANNEL,
  helpdesk: ["in_app", "push"],
  [CAMPAIGNS_CATEGORY]: EVERY_CHANNEL,
} as const satisfies Record<string, readonly NotificationChannel[]>;

export type OptionalCategory = keyof typeof OPTIONAL_CATEGORIES;

export function optionalCategories({
  getsCampaigns,
}: {
  getsCampaigns: boolean;
}): OptionalCategory[] {
  return (Object.keys(OPTIONAL_CATEGORIES) as OptionalCategory[]).filter(
    (category) => category !== CAMPAIGNS_CATEGORY || getsCampaigns,
  );
}

/** Categories whose email is off while a mobile device is registered. */
export const EMAIL_OPT_IN_CATEGORIES = [QUEUE_CATEGORY, REMINDER_CATEGORY, CHALLENGE_CATEGORY];

export interface ChannelPreferenceState {
  mandatoryCategories: string[];
  emailOptInCategories: string[];
  hasPushDevice: boolean;
  overrides: { category: string; channel: NotificationChannel; enabled: boolean }[];
}

export function emailDefault(state: Pick<ChannelPreferenceState, "hasPushDevice">): boolean {
  return !state.hasPushDevice;
}

export function channelEnabled(
  state: ChannelPreferenceState,
  category: string,
  channel: NotificationChannel,
): boolean {
  const override = state.overrides.find(
    (row) => row.category === category && row.channel === channel,
  );
  if (category === PROMOTIONAL_CATEGORY) return channel === "email" && override?.enabled === true;
  if (channel === "email" && state.emailOptInCategories.includes(category)) {
    // Queue notices always reach someone: without a device email can't be turned off.
    if (state.mandatoryCategories.includes(category) && !state.hasPushDevice) return true;
    return override?.enabled ?? emailDefault(state);
  }
  if (state.mandatoryCategories.includes(category)) return true;
  return override?.enabled ?? true;
}

/** Without a device, queue email is the only way to be reached, so it is locked on. */
export function emailLocked(state: ChannelPreferenceState, category: string): boolean {
  return state.mandatoryCategories.includes(category) && !state.hasPushDevice;
}
