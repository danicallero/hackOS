// Every date of the event's calendar and the order it must keep (H17, H24, H39, H47, H52).
// The API enforces it and the settings form shows it before saving.

export const EVENT_DATE_FIELDS = [
  "eventReminderScheduledAt",
  "eventStartsAt",
  "presenceAutoEntryAt",
  "hackingStartsAt",
  "projectDraftsOpenAt",
  "hackingEndsAt",
  "projectSubmissionsCloseAt",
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
  { earlier: "judgingStartsAt", later: "judgingEndsAt" },
];

/** Project dates left unset follow the hacking window (H17). */
export function resolveProjectDates(dates: EventDates): EventDates {
  return {
    ...dates,
    projectDraftsOpenAt: dates.projectDraftsOpenAt ?? dates.hackingStartsAt,
    projectSubmissionsCloseAt: dates.projectSubmissionsCloseAt ?? dates.hackingEndsAt,
  };
}

export function isDateOrderBroken(earlier: number | null, later: number | null): boolean {
  return earlier !== null && later !== null && later <= earlier;
}

export function eventDateOrderIssues(dates: EventDates): DateOrderIssue[] {
  const resolved = resolveProjectDates(dates);
  const followsHacking =
    dates.projectDraftsOpenAt === null && dates.projectSubmissionsCloseAt === null;
  return ORDERED_PAIRS.filter(({ earlier, later }) => {
    // Both project dates follow hacking, whose own pair already reports it.
    if (earlier === "projectDraftsOpenAt" && followsHacking) return false;
    return isDateOrderBroken(resolved[earlier], resolved[later]);
  });
}
