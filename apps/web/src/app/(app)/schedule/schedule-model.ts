import {
  type ActivityKind,
  DEFAULT_ACTIVITY_KIND,
  toActivityKind,
} from "@hackos/shared/activity-kinds";
import { instantToWallClock, wallClockToInstant } from "@hackos/shared/event-time";
import { roleAudienceId, type ScheduleAudience } from "@hackos/shared/schedule-form";
import { formatEventDate, formatHoursMinutes } from "@/lib/datetime";
import { getEventTimeZone } from "@/lib/event-time";
import type { MessageKey, Translate } from "@/lib/i18n";
import type { PublicScheduleItem } from "@/lib/logistics";
import { normalizeSearchText } from "@/lib/search-text";
import type { Tone } from "@/lib/tones";
import type { Language } from "@/lib/types";

export type ScheduleStatus = "draft" | "scheduled" | "public";

export const SCHEDULE_STATUS_TONES: Record<ScheduleStatus, Tone> = {
  draft: "neutral",
  scheduled: "warning",
  public: "info",
};

/** H47, H48: status is only who can see the item; whether it is running now is not part of it. */
export function scheduleStatus(item: PublicScheduleItem, now = Date.now()): ScheduleStatus {
  if (item.visibility === "shown") return "public";
  // A past publishAt on a hidden item is spent (the publisher flips visibility and leaves
  // publish_at), so only a future one means scheduled.
  const publishAtMs = item.publishAt ? new Date(item.publishAt).getTime() : null;
  return publishAtMs !== null && publishAtMs > now ? "scheduled" : "draft";
}

export function scheduleStatusLabel(status: ScheduleStatus, t: Translate): string {
  const labels: Record<ScheduleStatus, string> = {
    draft: t("hiddenOption"),
    scheduled: t("dataStatusScheduled"),
    public: t("statusPublic"),
  };
  return labels[status];
}

/** H59: staff always see everything and are never a stored audience. */
export function scheduleAudienceLabel(
  audience: ScheduleAudience,
  t: Translate,
  roleNames?: ReadonlyMap<number, string>,
): string {
  const roleId = roleAudienceId(audience);
  return (roleId !== null ? roleNames?.get(roleId) : undefined) ?? t("rolesTitle");
}

// H59

type ScheduleNavigationDirection =
  | "next"
  | "previous"
  | "nextInRow"
  | "previousInRow"
  | "nextInColumn"
  | "previousInColumn";

export function scheduleNavigationDirection(event: {
  key: string;
  shiftKey?: boolean;
}): ScheduleNavigationDirection | null {
  if (event.key === "Tab") return event.shiftKey ? "previous" : "next";
  if (event.key === "ArrowLeft") return "previousInRow";
  if (event.key === "ArrowRight") return "nextInRow";
  if (event.key === "ArrowUp") return "previousInColumn";
  if (event.key === "ArrowDown") return "nextInColumn";
  return null;
}

/** While editing, Left/Right belong to the caret or native date segments. */
export function editingNavigationDirection(event: {
  key: string;
  shiftKey?: boolean;
}): ScheduleNavigationDirection | null {
  const direction = scheduleNavigationDirection(event);
  return direction === "nextInRow" || direction === "previousInRow" ? null : direction;
}

// Days and clock readings are the event's (H45, H47).

export function scheduleDayLabel(
  iso: string,
  language: Language,
  timeZone: string = getEventTimeZone(),
): string {
  return formatEventDate(iso, language, "weekdayDayMonth", timeZone);
}

export function scheduleDayKey(iso: string, timeZone: string = getEventTimeZone()): string {
  return instantToWallClock(iso, timeZone).slice(0, 10);
}

export function scheduleTimeOfDay(
  iso: string,
  language: Language,
  timeZone: string = getEventTimeZone(),
): string {
  return formatEventDate(iso, language, "clock24", timeZone);
}

export function scheduleDuration(startsAt: string, endsAt: string): string {
  return formatHoursMinutes((new Date(endsAt).getTime() - new Date(startsAt).getTime()) / 60_000);
}

export function timeInputValue(iso: string, timeZone: string = getEventTimeZone()): string {
  return instantToWallClock(iso, timeZone).slice(11, 16);
}

/**
 * H59: lenient, e.g. "9", "930", "9.30" or "9h30"; out-of-range values are rejected rather than
 * wrapped.
 */
export function parseTimeOfDay(raw: string): string | null {
  const cleaned = raw
    .trim()
    .replace(/[.,;hH]/g, ":")
    .replace(/:$/, "");
  const match =
    /^(\d{1,2})(?::(\d{1,2}))?$/.exec(cleaned) ??
    /^(\d{1,2})(\d{2})$/.exec(cleaned.replace(/:/g, ""));
  if (!match) return null;

  const hours = Number(match[1]);
  const minutes = match[2] === undefined ? 0 : Number(match[2]);
  if (!Number.isInteger(hours) || !Number.isInteger(minutes)) return null;
  if (hours > 23 || minutes > 59) return null;
  return `${String(hours).padStart(2, "0")}:${String(minutes).padStart(2, "0")}`;
}

export function withTimeOfDay(
  iso: string,
  hhmm: string,
  timeZone: string = getEventTimeZone(),
): string | null {
  if (!/^\d{2}:\d{2}$/.test(hhmm)) return null;
  const wall = instantToWallClock(iso, timeZone);
  if (!wall) return null;
  return wallClockToInstant(`${wall.slice(0, 10)}T${hhmm}`, timeZone);
}

/** A DST day is not 24 h. */
function addWallDays(ms: number, days: number, timeZone: string = getEventTimeZone()): number {
  const wall = instantToWallClock(new Date(ms).toISOString(), timeZone, true);
  const [y, m, d] = wall.slice(0, 10).split("-").map(Number);
  const moved = new Date(Date.UTC(y, m - 1, d + days)).toISOString().slice(0, 10);
  const iso = wallClockToInstant(`${moved}T${wall.slice(11)}`, timeZone);
  return iso ? new Date(iso).getTime() : ms + days * 86_400_000;
}

/**
 * H59: a midnight crossing in the inline cells is only a night session; a longer roll is far
 * more likely a typo that would silently move the item to another date.
 */
export const MAX_INLINE_ROLLED_HOURS = 12;

type ScheduleTimeEdit =
  | { ok: true; startsAt: string; endsAt: string; rolledToNextDay: boolean }
  | { ok: false; reason: "invalidTime" | "rolledWindowTooLong" };

/**
 * H59: "00:00" as the end of a 23:00 item means midnight tonight, since an inline cell has no
 * date field.
 */
export function withTimeOfDayAcrossMidnight(
  startsAt: string,
  endsAt: string,
  field: "startsAt" | "endsAt",
  hhmm: string,
): ScheduleTimeEdit {
  const next = withTimeOfDay(field === "startsAt" ? startsAt : endsAt, hhmm);
  if (!next) return { ok: false, reason: "invalidTime" };

  const fixed = new Date(field === "startsAt" ? endsAt : startsAt).getTime();
  const edited = new Date(next).getTime();
  if (Number.isNaN(fixed) || Number.isNaN(edited)) return { ok: false, reason: "invalidTime" };

  const start = field === "startsAt" ? edited : fixed;
  const end = field === "startsAt" ? fixed : edited;
  if (end > start) {
    return {
      ok: true,
      startsAt: field === "startsAt" ? next : startsAt,
      endsAt: field === "startsAt" ? endsAt : next,
      rolledToNextDay: false,
    };
  }

  const rolledEnd = addWallDays(end, 1);
  if (rolledEnd - start > MAX_INLINE_ROLLED_HOURS * 60 * 60 * 1000) {
    return { ok: false, reason: "rolledWindowTooLong" };
  }
  return {
    ok: true,
    startsAt: field === "startsAt" ? next : startsAt,
    endsAt: new Date(rolledEnd).toISOString(),
    rolledToNextDay: true,
  };
}

export function withDate(
  iso: string,
  targetDateIso: string,
  timeZone: string = getEventTimeZone(),
): string | null {
  const wall = instantToWallClock(iso, timeZone);
  if (!wall) return null;

  // A YYYY-MM-DD value is a calendar date, not a UTC instant (H59).
  const calendarMatch = /^(\d{4}-\d{2}-\d{2})$/.exec(targetDateIso);
  const targetDate = calendarMatch
    ? calendarMatch[1]
    : instantToWallClock(targetDateIso, timeZone).slice(0, 10);
  if (!targetDate) return null;
  return wallClockToInstant(`${targetDate}T${wall.slice(11)}`, timeZone);
}

export const DRAFT_DEFAULT_MINUTES = 30;
const DRAFT_DEFAULT_START_HOUR = 9;

const MINUTE_MS = 60_000;

function dayStartMs(dayKey: string, timeZone: string = getEventTimeZone()): number | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dayKey)) return null;
  const iso = wallClockToInstant(`${dayKey}T00:00`, timeZone);
  return iso ? new Date(iso).getTime() : null;
}

/**
 * H59: zero gaps and overlaps still get a default length because the API rejects zero-length
 * activities.
 */
export function draftWindowBetween(
  previousEndsAt: string | null,
  nextStartsAt: string | null,
  dayKey: string,
): { startsAt: string; endsAt: string } | null {
  const dayStart = dayStartMs(dayKey);
  if (dayStart === null) return null;
  const defaultMs = DRAFT_DEFAULT_MINUTES * MINUTE_MS;

  const previous = previousEndsAt ? new Date(previousEndsAt).getTime() : Number.NaN;
  const next = nextStartsAt ? new Date(nextStartsAt).getTime() : Number.NaN;

  if (!Number.isNaN(previous)) {
    const start = previous;
    const untilNext = Number.isNaN(next) ? Number.POSITIVE_INFINITY : next - start;
    const length = untilNext > 0 ? Math.min(defaultMs, untilNext) : defaultMs;
    return {
      startsAt: new Date(start).toISOString(),
      endsAt: new Date(start + length).toISOString(),
    };
  }

  if (!Number.isNaN(next)) {
    // Never back into the previous day, which would move the row to another group.
    const start = Math.max(next - defaultMs, dayStart);
    if (start >= next) {
      return {
        startsAt: new Date(next).toISOString(),
        endsAt: new Date(next + defaultMs).toISOString(),
      };
    }
    return { startsAt: new Date(start).toISOString(), endsAt: new Date(next).toISOString() };
  }

  const defaultStart = wallClockToInstant(
    `${dayKey}T${String(DRAFT_DEFAULT_START_HOUR).padStart(2, "0")}:00`,
    getEventTimeZone(),
  );
  const start = defaultStart ? new Date(defaultStart).getTime() : dayStart;
  return {
    startsAt: new Date(start).toISOString(),
    endsAt: new Date(start + defaultMs).toISOString(),
  };
}

export function ownerDisplayName(owner: {
  name: string | null;
  surname: string | null;
  email?: string;
  freeTextName: string | null;
}): string {
  return (
    owner.freeTextName ??
    ([owner.name, owner.surname].filter(Boolean).join(" ") || owner.email || "")
  );
}

export function ownerNames(item: PublicScheduleItem): string {
  return (item.owners ?? []).map(ownerDisplayName).join(", ");
}

export interface DayGroup {
  label: string;
  date: string;
  items: PublicScheduleItem[];
}

/** H59 */
export interface ScheduleDraft {
  dayKey: string;
  /** 0 is above the first row, `items.length` below the last. */
  index: number;
  startsAt: string;
  endsAt: string;
}

export function groupByDay(
  items: PublicScheduleItem[],
  language: Parameters<typeof scheduleDayLabel>[1],
) {
  const groups: DayGroup[] = [];
  for (const item of items) {
    const date = scheduleDayKey(item.startsAt);
    const label = scheduleDayLabel(item.startsAt, language);
    const last = groups.at(-1);
    if (last?.date === date) last.items.push(item);
    else groups.push({ label, date, items: [item] });
  }
  return groups;
}

export function compareScheduleItems(a: PublicScheduleItem, b: PublicScheduleItem): number {
  const startDelta = new Date(a.startsAt).getTime() - new Date(b.startsAt).getTime();
  return startDelta || a.id - b.id;
}

/** H59 */
export function filterScheduleItems(
  items: PublicScheduleItem[],
  {
    query,
    audienceFilter,
    everyoneFilter,
    kindFilter,
  }: {
    query: string;
    audienceFilter: ReadonlySet<ScheduleAudience>;
    everyoneFilter: boolean;
    kindFilter: ReadonlySet<ActivityKind>;
  },
): PublicScheduleItem[] {
  const q = normalizeSearchText(query);
  let list = q
    ? items.filter((item) =>
        normalizeSearchText(
          `${item.title} ${item.location ?? ""} ${Object.values(item.locationI18n ?? {}).join(" ")} ${ownerNames(item)}`,
        ).includes(q),
      )
    : items;
  if (audienceFilter.size > 0 || everyoneFilter) {
    list = list.filter((item) => {
      const audiences = item.audiences ?? [];
      if (audiences.length === 0) return everyoneFilter;
      return audiences.some((a) => audienceFilter.has(a));
    });
  }
  if (kindFilter.size > 0) {
    list = list.filter((item) =>
      kindFilter.has(toActivityKind(item.type) ?? DEFAULT_ACTIVITY_KIND),
    );
  }
  // groupByDay only merges adjacent items, so sort first.
  return [...list].sort(compareScheduleItems);
}

/** H48, H50: one language is enough; returns null when none has a title. */

export const SPONSORSHIP_STATES = ["free", "held", "noActivity", "reference"] as const;
export type SponsorshipState = (typeof SPONSORSHIP_STATES)[number];

export const SPONSORSHIP_LABEL_KEYS = {
  free: "slotUnclaimed",
  held: "slotTaken",
  noActivity: "scheduleSlotNoActivity",
  reference: "scheduleReferenceMark",
} as const satisfies Record<SponsorshipState, MessageKey>;

export const SPONSORSHIP_TONES: Record<SponsorshipState, Tone> = {
  free: "warning",
  held: "success",
  noActivity: "warning",
  reference: "info",
};

/** H68 */
export function sponsorshipStates(item: PublicScheduleItem): SponsorshipState[] {
  const states: SponsorshipState[] = [];
  if (item.sponsorSlot) states.push(item.claimedBy ? "held" : "free");
  if (item.claimedBy && item.sponsorActivityId === null) states.push("noActivity");
  if (item.sponsorReference) states.push("reference");
  return states;
}
