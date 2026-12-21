import { CAPABILITIES, type Capability } from "@hackos/shared/capabilities";
import type { MessageKey } from "./i18n";

/** One list shared by sidebar, quick search and page, so none can offer a view the others miss (H8/H55). */
export interface ObjectView<Id extends string = string> {
  id: Id;
  title: MessageKey;
  href: string;
  anyCapability: Capability[];
}

const view = <Id extends string>(
  base: string,
  id: Id,
  title: MessageKey,
  anyCapability: Capability[],
  first = false,
): ObjectView<Id> => ({
  id,
  title,
  href: first ? base : `${base}?view=${id}`,
  anyCapability,
});

export const PEOPLE_VIEWS = [
  // Owner decision 1: scanning volunteers read the list, trimmed by the API.
  view(
    "/users",
    "all",
    "viewAll",
    [
      CAPABILITIES.USERS_READ,
      CAPABILITIES.ACCREDIT_SCAN,
      CAPABILITIES.ACTIVITY_SCAN,
      CAPABILITIES.PRESENCE_SCAN,
      CAPABILITIES.LOGISTICS_STATS,
    ],
    true,
  ),
  view("/users", "presence", "peopleViewPresence", [
    CAPABILITIES.PRESENCE_SCAN,
    CAPABILITIES.LOGISTICS_STATS,
  ]),
  view("/users", "hours", "presenceHoursTab", [CAPABILITIES.PRESENCE_SCAN]),
  view("/users", "certificates", "certificates", [CAPABILITIES.PRESENCE_MANAGE]),
  view("/users", "helpers", "peopleViewHelpers", [
    CAPABILITIES.HELPDESK_MANAGE,
    CAPABILITIES.HELPDESK_COVERAGE,
  ]),
  view("/users", "invites", "invitationManagement", [
    CAPABILITIES.INVITES_MANAGE,
    CAPABILITIES.SPONSORS_MANAGE,
  ]),
] as const;
export type PeopleViewId = (typeof PEOPLE_VIEWS)[number]["id"];

export const PROGRAMME_VIEWS = [
  view(
    "/schedule",
    "all",
    "viewAll",
    [CAPABILITIES.SCHEDULE_READ, CAPABILITIES.SCHEDULE_MANAGE],
    true,
  ),
  view("/schedule", "attendance", "attendanceTab", [
    CAPABILITIES.ACTIVITY_SCAN,
    CAPABILITIES.LOGISTICS_STATS,
    CAPABILITIES.EXPORTS_RUN,
  ]),
  view("/schedule", "rsvp", "rsvpOverviewTitle", [CAPABILITIES.LOGISTICS_STATS]),
  view("/schedule", "diets", "rsvpTabDietary", [CAPABILITIES.MEAL_PLANS_EXPORT]),
  view("/schedule", "talks", "sponsorScheduleTab", [
    CAPABILITIES.SCHEDULE_MANAGE,
    CAPABILITIES.SPONSORS_MANAGE,
  ]),
] as const;
export type ProgrammeViewId = (typeof PROGRAMME_VIEWS)[number]["id"];

export const COMPANY_VIEWS = [
  view("/enterprises", "all", "viewAll", [CAPABILITIES.SPONSORS_MANAGE], true),
  view("/enterprises", "merch", "sponsorMerch", [CAPABILITIES.SPONSORS_MANAGE]),
  view("/enterprises", "stands", "standsView", [CAPABILITIES.SPONSORS_MANAGE]),
] as const;
export type CompanyViewId = (typeof COMPANY_VIEWS)[number]["id"];

export const anyViewCapability = (views: readonly ObjectView[]): Capability[] => [
  ...new Set(views.flatMap((item) => item.anyCapability)),
];

export function allowedViews<V extends ObjectView>(
  views: readonly V[],
  canAny: (...capabilities: Capability[]) => boolean,
): V[] {
  return views.filter((item) => canAny(...item.anyCapability));
}

/** An address naming a view the caller may not open falls back to their first. */
export function resolveView<V extends ObjectView>(
  views: readonly V[],
  requested: string | null,
): V | undefined {
  return views.find((item) => item.id === requested) ?? views[0];
}
