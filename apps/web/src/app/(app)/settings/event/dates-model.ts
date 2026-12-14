// The event's dates as one editable calendar (H11, H17, H24, H39, H47, H52).
// Values are the event's wall clock, "yyyy-MM-ddTHH:mm", "" while unset.

import { CAPABILITIES } from "@hackos/shared/capabilities";
import {
  EVENT_DATE_FIELDS,
  type EventDateField,
  type EventDates,
  eventDateOrderIssues,
  isDateOrderBroken,
} from "@hackos/shared/event-dates";
import { fromLocalInputValue, toLocalInputValue } from "@/lib/datetime";
import type { MessageKey } from "@/lib/i18n";
import type { EventDatesConfig } from "@/lib/types";

/** Stored in place of a date that happens whenever another one does. */
export const FOLLOW = "follow";

type WindowEdge = "openAt" | "closeAt";
export type MomentKey = EventDateField | `application:${number}:${WindowEdge}`;
export type Values = Record<MomentKey, string>;

export interface Moment {
  key: MomentKey;
  label: MessageKey;
  /** What the date belongs to when its label is shared by several. */
  context?: string;
  description?: MessageKey;
  follows?: { key: EventDateField; label: MessageKey };
  /** What leaving it without a date means, when that is a choice. */
  unset?: MessageKey;
}

export interface Access {
  event: boolean;
  presence: boolean;
  judging: boolean;
  applications: boolean;
}

export const ACCESS_CAPABILITIES = {
  event: CAPABILITIES.EVENT_MANAGE,
  presence: CAPABILITIES.PRESENCE_MANAGE,
  judging: CAPABILITIES.QUEUE_ADMIN,
  applications: CAPABILITIES.APPLICATIONS_MANAGE,
} as const satisfies Record<keyof Access, string>;

const EVENT_MOMENTS: readonly (Moment & { key: EventDateField; access: keyof Access })[] = [
  {
    key: "eventReminderScheduledAt",
    access: "event",
    label: "eventReminderTitle",
    description: "eventReminderAudience",
    unset: "eventReminderNotSent",
  },
  {
    key: "eventStartsAt",
    access: "event",
    label: "eventStartsLabel",
    description: "eventStartsDesc",
  },
  {
    key: "presenceAutoEntryAt",
    access: "presence",
    label: "automaticEntryTime",
    description: "automaticEntryTimeDesc",
    follows: { key: "eventStartsAt", label: "whenEventStarts" },
    unset: "automaticEntryNone",
  },
  { key: "hackingStartsAt", access: "event", label: "hackingStartsLabel" },
  {
    key: "projectDraftsOpenAt",
    access: "event",
    label: "projectDraftsOpenAtLabel",
    follows: { key: "hackingStartsAt", label: "whenHackingStarts" },
  },
  { key: "hackingEndsAt", access: "event", label: "hackingEndsLabel" },
  {
    key: "projectSubmissionsCloseAt",
    access: "event",
    label: "projectSubmissionsCloseAtLabel",
    follows: { key: "hackingEndsAt", label: "whenHackingEnds" },
  },
  { key: "judgingStartsAt", access: "judging", label: "judgingStartsLabel" },
  { key: "judgingEndsAt", access: "judging", label: "judgingEndsLabel" },
  {
    key: "projectGalleryOpensAt",
    access: "event",
    label: "projectGalleryOpensAtLabel",
    unset: "projectGalleryNeverOpens",
  },
  { key: "eventEndsAt", access: "event", label: "eventEndsLabel", description: "eventEndsDesc" },
];

/** The dates this person may change, in the order an event runs. */
export function editableMoments(saved: EventDatesConfig, access: Access): Moment[] {
  const windows = saved.applications.flatMap<Moment>(({ id, name }) => [
    {
      key: `application:${id}:openAt`,
      label: "applicationsOpen",
      context: name,
      unset: "openImmediately",
    },
    {
      key: `application:${id}:closeAt`,
      label: "applicationsClose",
      context: name,
      unset: "neverCloses",
    },
  ]);
  const event = EVENT_MOMENTS.filter((moment) => access[moment.access]).map(
    ({ access: _owner, ...moment }): Moment =>
      // The entry time is stored as its own instant: only who owns both can tie them.
      moment.key === "presenceAutoEntryAt" && !access.event
        ? { ...moment, follows: undefined }
        : moment,
  );
  return [...(access.applications ? windows : []), ...event];
}

export function savedValues(saved: EventDatesConfig, access: Access): Values {
  const wall = (iso: string | null) => toLocalInputValue(iso, saved.timezone);
  const reminder = saved.eventReminder;
  const values: Record<string, string> = {};
  for (const field of EVENT_DATE_FIELDS) {
    values[field] =
      field === "eventReminderScheduledAt"
        ? wall(reminder?.status === "scheduled" ? reminder.scheduled_at : null)
        : wall(saved[field]);
  }
  for (const { id, openAt, closeAt } of saved.applications) {
    values[`application:${id}:openAt`] = wall(openAt);
    values[`application:${id}:closeAt`] = wall(closeAt);
  }
  values.projectDraftsOpenAt ||= FOLLOW;
  values.projectSubmissionsCloseAt ||= FOLLOW;
  if (access.event && values.presenceAutoEntryAt === values.eventStartsAt) {
    values.presenceAutoEntryAt = FOLLOW;
  }
  return values as Values;
}

/** Whether the moment has no date of its own and takes the one it follows. */
export function isFollowing(moment: Moment, values: Values): boolean {
  return moment.follows !== undefined && values[moment.key] === FOLLOW;
}

/** A date left blank goes back to what it follows, unless blank is a choice of its own. */
export function withoutBlanks(moments: Moment[], values: Partial<Values>): Partial<Values> {
  const filled = { ...values };
  for (const { key, follows, unset } of moments) {
    if (follows && !unset && filled[key] === "") filled[key] = FOLLOW;
  }
  return filled;
}

/** When the moment happens, "" while it has no date. */
export function resolvedValue(moment: Moment, values: Values): string {
  if (isFollowing(moment, values) && moment.follows) return values[moment.follows.key];
  return values[moment.key];
}

export interface DayGroup {
  /** "yyyy-MM-dd", "" for the moments without a date. */
  day: string;
  moments: Moment[];
}

/** Chronological days; moments at the same time keep the order an event runs in. */
export function groupByDay(moments: Moment[], values: Values): DayGroup[] {
  const dated = moments
    .map((moment) => ({ moment, at: resolvedValue(moment, values) }))
    .sort((a, b) => (a.at && b.at ? a.at.localeCompare(b.at) : Number(!a.at) - Number(!b.at)));
  const groups: DayGroup[] = [];
  for (const { moment, at } of dated) {
    const day = at.slice(0, 10);
    const last = groups.at(-1);
    if (last?.day === day) last.moments.push(moment);
    else groups.push({ day, moments: [moment] });
  }
  return groups;
}

/** The day an undated moment proposes: the closest one set before it (H47). */
export function suggestedDay(moments: Moment[], values: Values, key: MomentKey): string {
  let day = "";
  for (const moment of moments) {
    if (moment.key === key) break;
    day = resolvedValue(moment, values).slice(0, 10) || day;
  }
  return day;
}

export type DateIssue =
  | { kind: "order"; earlier: MomentKey }
  | { kind: "reminderDetails" }
  | { kind: "reminderDate" };

export function dateIssues(
  moments: Moment[],
  values: Values,
  saved: EventDatesConfig,
  now: number,
): Map<MomentKey, DateIssue> {
  const ms = (value: string) => {
    const iso = value === FOLLOW ? null : fromLocalInputValue(value, saved.timezone);
    return iso ? Date.parse(iso) : null;
  };
  const dates = Object.fromEntries(
    EVENT_DATE_FIELDS.map((field) => [field, ms(values[field])]),
  ) as EventDates;
  const found = new Map<MomentKey, DateIssue>();
  for (const { earlier, later } of eventDateOrderIssues(dates)) {
    if (earlier !== "eventReminderScheduledAt") found.set(later, { kind: "order", earlier });
  }
  for (const { id } of saved.applications) {
    const opens = `application:${id}:openAt` as const;
    const closes = `application:${id}:closeAt` as const;
    if (isDateOrderBroken(ms(values[opens]), ms(values[closes]))) {
      found.set(closes, { kind: "order", earlier: opens });
    }
  }
  const sendAt = dates.eventReminderScheduledAt;
  if (sendAt !== null) {
    if (!saved.name?.trim() || dates.eventStartsAt === null) {
      found.set("eventReminderScheduledAt", { kind: "reminderDetails" });
    } else if (sendAt <= now || sendAt >= dates.eventStartsAt) {
      found.set("eventReminderScheduledAt", { kind: "reminderDate" });
    }
  }
  const editable = new Set(moments.map((moment) => moment.key));
  for (const key of found.keys()) if (!editable.has(key)) found.delete(key);
  return found;
}

/** Queues are generated from what is already submitted, so later projects miss them (H17, H39). */
export function closesAfterJudgingStarts(moment: Moment, values: Values): boolean {
  return (
    moment.key === "projectSubmissionsCloseAt" &&
    values.judgingStartsAt !== "" &&
    resolvedValue(moment, values) > values.judgingStartsAt
  );
}

/** Only what differs from the saved dates, as the API takes it. */
export function changedDates(
  moments: Moment[],
  saved: EventDatesConfig,
  before: Values,
  after: Values,
): Record<string, unknown> {
  // Project dates are stored unset while they follow hacking; the entry time has no such state.
  const stored = (moment: Moment, values: Values) => {
    if (!isFollowing(moment, values)) return values[moment.key];
    return moment.key === "presenceAutoEntryAt" ? resolvedValue(moment, values) : "";
  };
  const body: Record<string, unknown> = {};
  const forms = new Map<number, Record<string, unknown>>();
  for (const moment of moments) {
    const value = stored(moment, after);
    if (value === stored(moment, before)) continue;
    const instant = fromLocalInputValue(value, saved.timezone);
    const [owner, id, edge] = moment.key.split(":");
    if (owner !== "application" || !edge) {
      body[moment.key] = instant;
      continue;
    }
    const form = forms.get(Number(id)) ?? { id: Number(id) };
    form[edge] = instant;
    forms.set(Number(id), form);
  }
  if (forms.size > 0) body.applications = [...forms.values()];
  return body;
}
