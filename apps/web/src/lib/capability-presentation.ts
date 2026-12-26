import { CAPABILITIES, type Capability } from "@hackos/shared/capabilities";
import type { MessageKey, Translate } from "@/lib/i18n";
import type { PermissionState } from "@/lib/types";
import { normalizeSearchText } from "./search-text";

/**
 * H8: capability keys never reach the UI (docs/DESIGN.md §10). Each one is the ending of two texts:
 * `capabilityDescription…`, its full title, and `capabilityName…`, short enough to join in a
 * sentence with others.
 */
const CAPABILITY_TEXTS = {
  [CAPABILITIES.HELPDESK_OFFER]: "HelpdeskOffer",
  [CAPABILITIES.HELPDESK_REQUEST]: "HelpdeskRequest",
  [CAPABILITIES.HELPDESK_COVERAGE]: "HelpdeskCoverage",
  [CAPABILITIES.HELPDESK_MANAGE]: "HelpdeskManage",
  [CAPABILITIES.ADMIN_ALL]: "AdminAll",
  [CAPABILITIES.USERS_READ]: "UsersRead",
  [CAPABILITIES.USERS_WRITE]: "UsersWrite",
  [CAPABILITIES.PERMISSIONS_MANAGE]: "PermissionsManage",
  [CAPABILITIES.INVITES_MANAGE]: "InvitesManage",
  [CAPABILITIES.APPLICATIONS_MANAGE]: "ApplicationsManage",
  [CAPABILITIES.APPLICATIONS_REVIEW]: "ApplicationsReview",
  [CAPABILITIES.APPLICATIONS_DECIDE]: "ApplicationsDecide",
  [CAPABILITIES.APPLICATIONS_CONFIRM_OVERRIDE]: "ApplicationsConfirmOverride",
  [CAPABILITIES.APPLICATIONS_EDIT_RESPONSE]: "ApplicationsEditResponse",
  [CAPABILITIES.STATISTICS_MANAGE]: "StatisticsManage",
  [CAPABILITIES.PROJECTS_READ]: "ProjectsRead",
  [CAPABILITIES.PROJECTS_EDIT]: "ProjectsEdit",
  [CAPABILITIES.ACCREDIT_SCAN]: "AccreditScan",
  [CAPABILITIES.PRESENCE_SCAN]: "PresenceScan",
  [CAPABILITIES.ACTIVITY_SCAN]: "ActivityScan",
  [CAPABILITIES.LOGISTICS_STATS]: "LogisticsStats",
  [CAPABILITIES.INTOLERANCES_MANAGE]: "IntolerancesManage",
  [CAPABILITIES.MEAL_PLANS_EXPORT]: "MealPlansExport",
  [CAPABILITIES.MEAL_PLANS_MANAGE]: "MealPlansManage",
  [CAPABILITIES.QUEUE_STATUS]: "QueueStatus",
  [CAPABILITIES.QUEUE_OPERATE]: "QueueOperate",
  [CAPABILITIES.QUEUE_ADMIN]: "QueueAdmin",
  [CAPABILITIES.JUDGE_PANEL]: "JudgePanel",
  [CAPABILITIES.JUDGING_EXPORT]: "JudgingExport",
  [CAPABILITIES.SPONSORS_MANAGE]: "SponsorsManage",
  [CAPABILITIES.CHALLENGES_MANAGE]: "ChallengesManage",
  [CAPABILITIES.SCHEDULE_READ]: "ScheduleRead",
  [CAPABILITIES.SCHEDULE_MANAGE]: "ScheduleManage",
  [CAPABILITIES.ANNOUNCEMENTS_MANAGE]: "AnnouncementsManage",
  [CAPABILITIES.TV_CONTROL]: "TvControl",
  [CAPABILITIES.EVENT_MANAGE]: "EventManage",
  [CAPABILITIES.VENUE_MANAGE]: "VenueManage",
  [CAPABILITIES.WALLET_MANAGE]: "WalletManage",
  [CAPABILITIES.PRESENCE_MANAGE]: "PresenceManage",
  [CAPABILITIES.NOTIFICATIONS_SEND]: "NotificationsSend",
  [CAPABILITIES.AUDIT_READ]: "AuditRead",
  [CAPABILITIES.EXPORTS_RUN]: "ExportsRun",
} as const satisfies Record<Capability, string>;

/**
 * H8: one group per area, the same split the default teams follow, so a role reads as "this area".
 * Everyday permissions come first in each group and the areas only a director needs come last.
 */
const CAPABILITY_GROUPS = [
  {
    label: "workspaceApplications",
    capabilities: [
      CAPABILITIES.APPLICATIONS_REVIEW,
      CAPABILITIES.APPLICATIONS_DECIDE,
      CAPABILITIES.APPLICATIONS_EDIT_RESPONSE,
      CAPABILITIES.APPLICATIONS_CONFIRM_OVERRIDE,
      CAPABILITIES.APPLICATIONS_MANAGE,
    ],
  },
  {
    label: "capabilityGroupJudging",
    capabilities: [
      CAPABILITIES.PROJECTS_READ,
      CAPABILITIES.PROJECTS_EDIT,
      CAPABILITIES.JUDGE_PANEL,
      CAPABILITIES.QUEUE_STATUS,
      CAPABILITIES.QUEUE_OPERATE,
      CAPABILITIES.QUEUE_ADMIN,
      CAPABILITIES.JUDGING_EXPORT,
    ],
  },
  {
    label: "workspaceLogistics",
    capabilities: [
      CAPABILITIES.ACCREDIT_SCAN,
      CAPABILITIES.PRESENCE_SCAN,
      CAPABILITIES.ACTIVITY_SCAN,
      CAPABILITIES.LOGISTICS_STATS,
      CAPABILITIES.MEAL_PLANS_EXPORT,
      CAPABILITIES.MEAL_PLANS_MANAGE,
      CAPABILITIES.INTOLERANCES_MANAGE,
      CAPABILITIES.PRESENCE_MANAGE,
      CAPABILITIES.VENUE_MANAGE,
    ],
  },
  {
    label: "capabilityGroupProgramme",
    capabilities: [
      CAPABILITIES.SCHEDULE_READ,
      CAPABILITIES.SCHEDULE_MANAGE,
      CAPABILITIES.ANNOUNCEMENTS_MANAGE,
      CAPABILITIES.TV_CONTROL,
    ],
  },
  {
    label: "workspaceSponsors",
    capabilities: [CAPABILITIES.SPONSORS_MANAGE, CAPABILITIES.CHALLENGES_MANAGE],
  },
  {
    label: "helpDeskTitle",
    capabilities: [
      CAPABILITIES.HELPDESK_REQUEST,
      CAPABILITIES.HELPDESK_OFFER,
      CAPABILITIES.HELPDESK_COVERAGE,
      CAPABILITIES.HELPDESK_MANAGE,
    ],
  },
  {
    label: "workspaceEventSetup",
    capabilities: [
      CAPABILITIES.EVENT_MANAGE,
      CAPABILITIES.WALLET_MANAGE,
      CAPABILITIES.STATISTICS_MANAGE,
    ],
  },
  {
    label: "workspaceAccessAudit",
    capabilities: [
      CAPABILITIES.USERS_READ,
      CAPABILITIES.USERS_WRITE,
      CAPABILITIES.INVITES_MANAGE,
      CAPABILITIES.PERMISSIONS_MANAGE,
      CAPABILITIES.NOTIFICATIONS_SEND,
      CAPABILITIES.EXPORTS_RUN,
      CAPABILITIES.AUDIT_READ,
      CAPABILITIES.ADMIN_ALL,
    ],
  },
] as const satisfies readonly CapabilityGroupEntry[];

/** "" for a capability no longer in the catalog. */
export function capabilityTitle(cap: string, t: Translate): string {
  const text = CAPABILITY_TEXTS[cap as Capability] as
    | (typeof CAPABILITY_TEXTS)[Capability]
    | undefined;
  return text ? t(`capabilityDescription${text}`) : "";
}

export interface CapabilityGroupEntry {
  label: MessageKey;
  capabilities: readonly Capability[];
}

export function capabilityGroups(): readonly CapabilityGroupEntry[] {
  return CAPABILITY_GROUPS;
}

/** A role that lacks this few is told by what it lacks. */
const FEW_EXCEPTIONS = 4;

/** H8: what a role can do, read from its real permissions so an edited role is never misdescribed. */
export function roleSummary(
  capabilities: readonly { capability: string; state: PermissionState }[],
  t: Translate,
): string {
  const having = (state: PermissionState) =>
    new Set(capabilities.filter((c) => c.state === state).map((c) => c.capability));
  const named = (included: (capability: Capability) => boolean) =>
    CAPABILITY_GROUPS.flatMap((group): readonly Capability[] => group.capabilities).flatMap(
      (capability) =>
        capability !== CAPABILITIES.ADMIN_ALL && included(capability)
          ? [t(`capabilityName${CAPABILITY_TEXTS[capability]}`)]
          : [],
    );
  const allowed = having("allow");
  const denied = having("deny");
  const can = named((capability) => allowed.has(capability));
  const cannot = named((capability) => !allowed.has(capability));
  const blocks = named((capability) => denied.has(capability));

  if (allowed.has(CAPABILITIES.ADMIN_ALL) || cannot.length === 0) return t("roleCanDoEverything");
  if (cannot.length <= FEW_EXCEPTIONS)
    return t("roleCanDoAlmostEverything", { exceptions: cannot.join(", ") });
  const parts = [
    capitalize(can.join(", ")),
    blocks.length > 0 ? t("roleBlocks", { capabilities: blocks.join(", ") }) : "",
  ].filter(Boolean);
  return parts.join(". ") || t("roleCanDoNothing");
}

const capitalize = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);

export function filterCapabilityGroups(
  query: string,
  t: Translate,
): readonly CapabilityGroupEntry[] {
  const needle = normalizeSearchText(query);
  if (!needle) return capabilityGroups();
  const matches = (value: string) => normalizeSearchText(value).includes(needle);
  return capabilityGroups()
    .map((group) => ({
      label: group.label,
      capabilities: matches(t(group.label))
        ? group.capabilities
        : group.capabilities.filter((cap) => matches(capabilityTitle(cap, t))),
    }))
    .filter((group) => group.capabilities.length > 0);
}
