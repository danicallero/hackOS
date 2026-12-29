// Every date of the event's calendar and the order it must keep (H17, H24, H39, H47, H52, H62).
// The API enforces it and the settings form shows it before saving.

export const EVENT_DATE_FIELDS = [
  "eventReminderScheduledAt",
  "eventStartsAt",
  "presenceAutoEntryAt",
  "hackingStartsAt",
  "projectDraftsOpenAt",
  "helpersStartAt",
  "hackingEndsAt",
  "projectSubmissionsCloseAt",
  "helpersEndAt",
  "judgingStartsAt",
  "judgingEndsAt",
  "projectGalleryOpensAt",
  "eventEndsAt",
] as const;

export type EventDateField = (typeof EVENT_DATE_FIELDS)[number];

/** Epoch milliseconds per date; null while unset. */
export type EventDates = Record<EventDateField, number | null>;

export interface DateOrderIssue {
  /** The date that comes too early. */
  later: EventDateField;
  /** The date it must follow. */
  earlier: EventDateField;
}

const ORDERED_PAIRS: readonly DateOrderIssue[] = [
  { earlier: "eventReminderScheduledAt", later: "eventStartsAt" },
  { earlier: "eventStartsAt", later: "eventEndsAt" },
  { earlier: "hackingStartsAt", later: "hackingEndsAt" },
  { earlier: "projectDraftsOpenAt", later: "projectSubmissionsCloseAt" },
  { earlier: "helpersStartAt", later: "helpersEndAt" },
  { earlier: "judgingStartsAt", later: "judgingEndsAt" },
];

type HelperWindowField =
  | "helpersStartAt"
  | "helpersEndAt"
  | "hackingStartsAt"
  | "hackingEndsAt"
  | "eventStartsAt"
  | "eventEndsAt";

/** H62: an end left unset follows the hacking, or the event while the hacking has no dates. */
export function resolveHelperWindow<T>(dates: Record<HelperWindowField, T | null>): {
  startsAt: T | null;
  endsAt: T | null;
} {
  const hacking = dates.hackingStartsAt !== null && dates.hackingEndsAt !== null;
  return {
    startsAt: dates.helpersStartAt ?? (hacking ? dates.hackingStartsAt : dates.eventStartsAt),
    endsAt: dates.helpersEndAt ?? (hacking ? dates.hackingEndsAt : dates.eventEndsAt),
  };
}

/** Dates left unset that follow another one (H17, H62). */
export function resolveFollowingDates(dates: EventDates): EventDates {
  const helpers = resolveHelperWindow(dates);
  return {
    ...dates,
    projectDraftsOpenAt: dates.projectDraftsOpenAt ?? dates.hackingStartsAt,
    projectSubmissionsCloseAt: dates.projectSubmissionsCloseAt ?? dates.hackingEndsAt,
    helpersStartAt: helpers.startsAt,
    helpersEndAt: helpers.endsAt,
  };
}

export function isDateOrderBroken(earlier: number | null, later: number | null): boolean {
  return earlier !== null && later !== null && later <= earlier;
}

export function eventDateOrderIssues(dates: EventDates): DateOrderIssue[] {
  const resolved = resolveFollowingDates(dates);
  return ORDERED_PAIRS.filter(({ earlier, later }) => {
    // When both follow another window, the pair of that window already reports it.
    const follows = earlier === "projectDraftsOpenAt" || earlier === "helpersStartAt";
    if (follows && dates[earlier] === null && dates[later] === null) return false;
    return isDateOrderBroken(resolved[earlier], resolved[later]);
  });
}

type ProjectWindowField =
  | "hackingStartsAt"
  | "hackingEndsAt"
  | "projectDraftsOpenAt"
  | "projectSubmissionsCloseAt";

/** Why a participant the API will not let create a project has to wait, or can no longer do it. */
export type ProjectCreationHold =
  | { reason: "notOpen"; opensAt: string }
  | { reason: "closed" }
  | { reason: "unavailable" };

/**
 * Reads the reason off the public event dates (H19). The API also refuses for reasons no date
 * explains (no event access, dates not set), so anything the dates do not prove is `unavailable`.
 */
export function projectCreationHold(
  event: { [Field in ProjectWindowField]?: string | null } | null,
  now: number = Date.now(),
): ProjectCreationHold {
  const opensAt = event?.projectDraftsOpenAt ?? event?.hackingStartsAt;
  const closesAt = event?.projectSubmissionsCloseAt ?? event?.hackingEndsAt;
  if (!opensAt || !closesAt) return { reason: "unavailable" };
  if (now > Date.parse(closesAt)) return { reason: "closed" };
  if (now < Date.parse(opensAt)) return { reason: "notOpen", opensAt };
  return { reason: "unavailable" };
}
