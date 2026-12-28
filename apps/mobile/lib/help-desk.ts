import type { AvailabilityInterval, HelperCard, HelpRequest } from "@hackos/shared/help-desk";
import { eventDayKey, formatEventTime } from "./event-time";
import type { RequestSort } from "./help-list-prefs-types";
import { canUseHelpDesk } from "./tabs";

export type {
  AvailabilityInterval,
  CoverageReport,
  HelperCard,
  HelperDetail,
  HelpRequest,
  HelpTopic,
  MeetingMode,
  MyHelperProfile,
} from "@hackos/shared/help-desk";

/** H65. */
export interface HelpChallenge {
  id: number;
  name: string;
}
export { coverageDays, validAvailability, validHelpRequest } from "@hackos/shared/help-desk";

export const canBrowseHelpDesk = canUseHelpDesk;

export interface HelperFilter {
  query: string;
  kinds: HelperCard["kind"][];
  roles?: string[];
  topicIds: number[];
}

/** H63: roles and categories are multi-select (any of each group); search matches name or topic. */
export function filterHelpers(helpers: HelperCard[], filter: HelperFilter): HelperCard[] {
  const needle = filter.query.trim().toLocaleLowerCase();
  return helpers.filter(
    (helper) =>
      (filter.kinds.length === 0 || filter.kinds.includes(helper.kind)) &&
      (!filter.roles?.length ||
        (helper.visibleRoleName !== null && filter.roles.includes(helper.visibleRoleName))) &&
      (filter.topicIds.length === 0 ||
        helper.topics.some((topic) => filter.topicIds.includes(topic.id))) &&
      (!needle ||
        [helper.displayName, ...helper.topics.map((topic) => topic.name)].some((value) =>
          value.toLocaleLowerCase().includes(needle),
        )),
  );
}

const DAY = { weekday: "short", day: "numeric", month: "short" } as const;
const CLOCK = { hour: "2-digit", minute: "2-digit" } as const;

/** Midnight closes the day it ends. */
export function endsOnLaterDay({ startsAt, endsAt }: AvailabilityInterval): boolean {
  return eventDayKey(Date.parse(endsAt) - 1) !== eventDayKey(startsAt);
}

export function clockRange(interval: AvailabilityInterval, language: string): string {
  // An end on a later day names it: "13:30 – Thu 10:00" reads as one overnight stretch.
  const endFormat = endsOnLaterDay(interval) ? ({ weekday: "short", ...CLOCK } as const) : CLOCK;
  return `${formatEventTime(interval.startsAt, language, CLOCK)} – ${formatEventTime(interval.endsAt, language, endFormat)}`;
}

export function dayLabel(value: string, language: string): string {
  return formatEventTime(value, language, DAY);
}

export function shortMoment(value: string, language: string, now = Date.now()): string {
  return eventDayKey(value) === eventDayKey(now)
    ? formatEventTime(value, language, CLOCK)
    : formatEventTime(value, language, { ...DAY, ...CLOCK });
}

/** One native toolbar icon button and the gap before the page edge: system metrics, not text. */
const TOOLBAR_ICON = 44;
const TOOLBAR_GAP = 8;
const TOOLBAR_EDGE = 16;
const TOOLBAR_LABEL_PADDING = 32;

/**
 * Room the bar's right-hand controls take, so a compact title ends before them. The native bar
 * items cannot be measured, so the icon count is exact and the one text label is measured by the
 * screen (`labelWidth`, 0 when there is none).
 */
export function toolbarInset({ icons, labelWidth }: { icons: number; labelWidth: number }): number {
  const label = labelWidth > 0 ? labelWidth + TOOLBAR_LABEL_PADDING : 0;
  const groups = (icons > 0 ? 1 : 0) + (label > 0 ? 1 : 0);
  return (
    TOOLBAR_EDGE +
    icons * TOOLBAR_ICON +
    label +
    Math.max(0, groups - 1) * TOOLBAR_GAP +
    TOOLBAR_GAP
  );
}

/** The queue filters: states and challenges, both empty meaning everything. */
export interface RequestFilters {
  statuses: HelpRequest["status"][];
  challengeIds: number[];
}

export function filterRequests(requests: HelpRequest[], filters: RequestFilters): HelpRequest[] {
  return requests.filter(
    (request) =>
      (filters.statuses.length === 0 || filters.statuses.includes(request.status)) &&
      (filters.challengeIds.length === 0 ||
        (request.challenge !== null && filters.challengeIds.includes(request.challenge.id))),
  );
}

/** A null sort keeps the server's order (the first-come queue); a sorted copy never mutates it. */
export function sortRequests(requests: HelpRequest[], sort: RequestSort | null): HelpRequest[] {
  if (!sort) return requests;
  const created = (request: HelpRequest) => Date.parse(request.createdAt);
  return [...requests].sort((a, b) => {
    if (sort === "oldest") return created(a) - created(b);
    return created(b) - created(a);
  });
}
