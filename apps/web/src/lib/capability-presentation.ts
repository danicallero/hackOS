import { CAPABILITIES, type Capability } from "@hackos/shared/capabilities";
import type { MessageKey, Translate } from "@/lib/i18n";
import type { PermissionState } from "@/lib/types";
import { normalizeSearchText } from "./search-text";

/**
 * H8: capability keys never reach the UI (docs/design/README.md § Copy and localization). `title` explains the permission;
 * `name` is short enough to join in a sentence with others.
 */
const CAPABILITY_TEXTS: Record<Capability, { title: MessageKey; name: MessageKey }> = {
  [CAPABILITIES.HELPDESK_OFFER]: {
    title: "capabilityDescriptionHelpdeskOffer",
    name: "capabilityNameHelpdeskOffer",
  },
  [CAPABILITIES.HELPDESK_REQUEST]: {
    title: "capabilityDescriptionHelpdeskRequest",
    name: "capabilityNameHelpdeskRequest",
  },
  [CAPABILITIES.HELPDESK_COVERAGE]: {
    title: "capabilityDescriptionHelpdeskCoverage",
    name: "capabilityNameHelpdeskCoverage",
  },
  [CAPABILITIES.HELPDESK_MANAGE]: {
    title: "capabilityDescriptionHelpdeskManage",
    name: "capabilityNameHelpdeskManage",
  },
  [CAPABILITIES.ADMIN_ALL]: { title: "capabilityDescriptionAdminAll", name: "roleCanDoEverything" },
  [CAPABILITIES.USERS_READ]: {
    title: "capabilityDescriptionUsersRead",
    name: "capabilityNameUsersRead",
  },
  [CAPABILITIES.USERS_WRITE]: {
    title: "capabilityDescriptionUsersWrite",
    name: "capabilityNameUsersWrite",
  },
  [CAPABILITIES.PERMISSIONS_MANAGE]: {
    title: "capabilityDescriptionPermissionsManage",
    name: "capabilityNamePermissionsManage",
  },
  [CAPABILITIES.INVITES_MANAGE]: {
    title: "capabilityDescriptionInvitesManage",
    name: "capabilityNameInvitesManage",
  },
  [CAPABILITIES.APPLICATIONS_MANAGE]: {
    title: "capabilityDescriptionApplicationsManage",
    name: "capabilityNameApplicationsManage",
  },
  [CAPABILITIES.APPLICATIONS_REVIEW]: {
    title: "capabilityDescriptionApplicationsReview",
    name: "capabilityNameApplicationsReview",
  },
  [CAPABILITIES.APPLICATIONS_DECIDE]: {
    title: "capabilityDescriptionApplicationsDecide",
    name: "capabilityNameApplicationsDecide",
  },
  [CAPABILITIES.APPLICATIONS_CONFIRM_OVERRIDE]: {
    title: "capabilityDescriptionApplicationsConfirmOverride",
    name: "capabilityNameApplicationsConfirmOverride",
  },
  [CAPABILITIES.APPLICATIONS_EDIT_RESPONSE]: {
    title: "capabilityDescriptionApplicationsEditResponse",
    name: "capabilityNameApplicationsEditResponse",
  },
  [CAPABILITIES.STATISTICS_MANAGE]: {
    title: "capabilityDescriptionStatisticsManage",
    name: "capabilityNameStatisticsManage",
  },
  [CAPABILITIES.PROJECTS_READ]: {
    title: "capabilityDescriptionProjectsRead",
    name: "capabilityNameProjectsRead",
  },
  [CAPABILITIES.PROJECTS_EDIT]: {
    title: "capabilityDescriptionProjectsEdit",
    name: "capabilityNameProjectsEdit",
  },
  [CAPABILITIES.ACCREDIT_SCAN]: {
    title: "capabilityDescriptionAccreditScan",
    name: "capabilityNameAccreditScan",
  },
  [CAPABILITIES.PRESENCE_SCAN]: {
    title: "capabilityDescriptionPresenceScan",
    name: "capabilityNamePresenceScan",
  },
  [CAPABILITIES.ACTIVITY_SCAN]: {
    title: "capabilityDescriptionActivityScan",
    name: "capabilityNameActivityScan",
  },
  [CAPABILITIES.LOGISTICS_STATS]: {
    title: "capabilityDescriptionLogisticsStats",
    name: "capabilityNameLogisticsStats",
  },
  [CAPABILITIES.INTOLERANCES_MANAGE]: {
    title: "capabilityDescriptionIntolerancesManage",
    name: "capabilityNameIntolerancesManage",
  },
  [CAPABILITIES.MEAL_PLANS_EXPORT]: {
    title: "capabilityDescriptionMealPlansExport",
    name: "capabilityNameMealPlansExport",
  },
  [CAPABILITIES.MEAL_PLANS_MANAGE]: {
    title: "capabilityDescriptionMealPlansManage",
    name: "capabilityNameMealPlansManage",
  },
  [CAPABILITIES.QUEUE_STATUS]: {
    title: "capabilityDescriptionQueueStatus",
    name: "capabilityNameQueueStatus",
  },
  [CAPABILITIES.QUEUE_OPERATE]: {
    title: "capabilityDescriptionQueueOperate",
    name: "capabilityNameQueueOperate",
  },
  [CAPABILITIES.QUEUE_ADMIN]: {
    title: "capabilityDescriptionQueueAdmin",
    name: "capabilityNameQueueAdmin",
  },
  [CAPABILITIES.JUDGE_PANEL]: {
    title: "capabilityDescriptionJudgePanel",
    name: "capabilityNameJudgePanel",
  },
  [CAPABILITIES.JUDGING_EXPORT]: {
    title: "capabilityDescriptionJudgingExport",
    name: "capabilityNameJudgingExport",
  },
  [CAPABILITIES.SPONSORS_MANAGE]: {
    title: "capabilityDescriptionSponsorsManage",
    name: "capabilityNameSponsorsManage",
  },
  [CAPABILITIES.CHALLENGES_MANAGE]: {
    title: "capabilityDescriptionChallengesManage",
    name: "capabilityNameChallengesManage",
  },
  [CAPABILITIES.SCHEDULE_READ]: {
    title: "capabilityDescriptionScheduleRead",
    name: "capabilityNameScheduleRead",
  },
  [CAPABILITIES.SCHEDULE_MANAGE]: {
    title: "capabilityDescriptionScheduleManage",
    name: "capabilityNameScheduleManage",
  },
  [CAPABILITIES.ANNOUNCEMENTS_MANAGE]: {
    title: "capabilityDescriptionAnnouncementsManage",
    name: "capabilityNameAnnouncementsManage",
  },
  [CAPABILITIES.TV_CONTROL]: {
    title: "capabilityDescriptionTvControl",
    name: "capabilityNameTvControl",
  },
  [CAPABILITIES.CAMPAIGNS_READ]: {
    title: "capabilityDescriptionCampaignsRead",
    name: "capabilityNameCampaignsRead",
  },
  [CAPABILITIES.CAMPAIGNS_WRITE]: {
    title: "capabilityDescriptionCampaignsWrite",
    name: "capabilityNameCampaignsWrite",
  },
  [CAPABILITIES.CAMPAIGNS_RENDER]: {
    title: "capabilityDescriptionCampaignsRender",
    name: "capabilityNameCampaignsRender",
  },
  [CAPABILITIES.CAMPAIGNS_APPROVE]: {
    title: "capabilityDescriptionCampaignsApprove",
    name: "capabilityNameCampaignsApprove",
  },
  [CAPABILITIES.CAMPAIGNS_SEND]: {
    title: "capabilityDescriptionCampaignsSend",
    name: "capabilityNameCampaignsSend",
  },
  [CAPABILITIES.CAMPAIGNS_PAST_EDITIONS]: {
    title: "capabilityDescriptionCampaignsPastEditions",
    name: "capabilityNameCampaignsPastEditions",
  },
  [CAPABILITIES.EVENT_MANAGE]: {
    title: "capabilityDescriptionEventManage",
    name: "capabilityNameEventManage",
  },
  [CAPABILITIES.VENUE_MANAGE]: {
    title: "capabilityDescriptionVenueManage",
    name: "capabilityNameVenueManage",
  },
  [CAPABILITIES.BRAND_MANAGE]: {
    title: "capabilityDescriptionBrandManage",
    name: "capabilityNameBrandManage",
  },
  [CAPABILITIES.WALLET_MANAGE]: {
    title: "capabilityDescriptionWalletManage",
    name: "capabilityNameWalletManage",
  },
  [CAPABILITIES.PRESENCE_MANAGE]: {
    title: "capabilityDescriptionPresenceManage",
    name: "capabilityNamePresenceManage",
  },
  [CAPABILITIES.NOTIFICATIONS_SEND]: {
    title: "capabilityDescriptionNotificationsSend",
    name: "capabilityNameNotificationsSend",
  },
  [CAPABILITIES.AUDIT_READ]: {
    title: "capabilityDescriptionAuditRead",
    name: "capabilityNameAuditRead",
  },
  [CAPABILITIES.EXPORTS_RUN]: {
    title: "capabilityDescriptionExportsRun",
    name: "capabilityNameExportsRun",
  },
};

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
      CAPABILITIES.CAMPAIGNS_READ,
      CAPABILITIES.CAMPAIGNS_WRITE,
      CAPABILITIES.CAMPAIGNS_RENDER,
      CAPABILITIES.CAMPAIGNS_APPROVE,
      CAPABILITIES.CAMPAIGNS_SEND,
      CAPABILITIES.CAMPAIGNS_PAST_EDITIONS,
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
      CAPABILITIES.BRAND_MANAGE,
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
  const text = (CAPABILITY_TEXTS as Partial<Record<string, { title: MessageKey }>>)[cap];
  return text ? t(text.title) : "";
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
          ? [t(CAPABILITY_TEXTS[capability].name)]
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
