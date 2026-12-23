import { ALL_CAPABILITIES, CAPABILITIES, type Capability } from "@hackos/shared/capabilities";
import type { MessageKey, Translate } from "@/lib/i18n";
import { normalizeSearchText } from "./search-text";

/** H8: capability keys never reach the UI (docs/DESIGN.md §10). */
const CAPABILITY_DESCRIPTION_KEYS: Record<Capability, MessageKey> = {
  [CAPABILITIES.HELPDESK_OFFER]: "capabilityDescriptionHelpdeskOffer",
  [CAPABILITIES.HELPDESK_REQUEST]: "capabilityDescriptionHelpdeskRequest",
  [CAPABILITIES.HELPDESK_COVERAGE]: "capabilityDescriptionHelpdeskCoverage",
  [CAPABILITIES.HELPDESK_MANAGE]: "capabilityDescriptionHelpdeskManage",
  [CAPABILITIES.ADMIN_ALL]: "capabilityDescriptionAdminAll",
  [CAPABILITIES.USERS_READ]: "capabilityDescriptionUsersRead",
  [CAPABILITIES.USERS_WRITE]: "capabilityDescriptionUsersWrite",
  [CAPABILITIES.PERMISSIONS_MANAGE]: "capabilityDescriptionPermissionsManage",
  [CAPABILITIES.INVITES_MANAGE]: "capabilityDescriptionInvitesManage",
  [CAPABILITIES.APPLICATIONS_MANAGE]: "capabilityDescriptionApplicationsManage",
  [CAPABILITIES.APPLICATIONS_REVIEW]: "capabilityDescriptionApplicationsReview",
  [CAPABILITIES.APPLICATIONS_DECIDE]: "capabilityDescriptionApplicationsDecide",
  [CAPABILITIES.APPLICATIONS_CONFIRM_OVERRIDE]: "capabilityDescriptionApplicationsConfirmOverride",
  [CAPABILITIES.APPLICATIONS_EDIT_RESPONSE]: "capabilityDescriptionApplicationsEditResponse",
  [CAPABILITIES.STATISTICS_MANAGE]: "capabilityDescriptionStatisticsManage",
  [CAPABILITIES.PROJECTS_READ]: "capabilityDescriptionProjectsRead",
  [CAPABILITIES.PROJECTS_EDIT]: "capabilityDescriptionProjectsEdit",
  [CAPABILITIES.ACCREDIT_SCAN]: "capabilityDescriptionAccreditScan",
  [CAPABILITIES.PRESENCE_SCAN]: "capabilityDescriptionPresenceScan",
  [CAPABILITIES.ACTIVITY_SCAN]: "capabilityDescriptionActivityScan",
  [CAPABILITIES.LOGISTICS_STATS]: "capabilityDescriptionLogisticsStats",
  [CAPABILITIES.INTOLERANCES_MANAGE]: "capabilityDescriptionIntolerancesManage",
  [CAPABILITIES.MEAL_PLANS_EXPORT]: "capabilityDescriptionMealPlansExport",
  [CAPABILITIES.MEAL_PLANS_MANAGE]: "capabilityDescriptionMealPlansManage",
  [CAPABILITIES.QUEUE_STATUS]: "capabilityDescriptionQueueStatus",
  [CAPABILITIES.QUEUE_OPERATE]: "capabilityDescriptionQueueOperate",
  [CAPABILITIES.QUEUE_ADMIN]: "capabilityDescriptionQueueAdmin",
  [CAPABILITIES.JUDGE_PANEL]: "capabilityDescriptionJudgePanel",
  [CAPABILITIES.JUDGING_EXPORT]: "capabilityDescriptionJudgingExport",
  [CAPABILITIES.SPONSORS_MANAGE]: "capabilityDescriptionSponsorsManage",
  [CAPABILITIES.CHALLENGES_MANAGE]: "capabilityDescriptionChallengesManage",
  [CAPABILITIES.SCHEDULE_READ]: "capabilityDescriptionScheduleRead",
  [CAPABILITIES.SCHEDULE_MANAGE]: "capabilityDescriptionScheduleManage",
  [CAPABILITIES.ANNOUNCEMENTS_MANAGE]: "capabilityDescriptionAnnouncementsManage",
  [CAPABILITIES.TV_CONTROL]: "capabilityDescriptionTvControl",
  [CAPABILITIES.CAMPAIGNS_READ]: "capabilityDescriptionCampaignsRead",
  [CAPABILITIES.CAMPAIGNS_WRITE]: "capabilityDescriptionCampaignsWrite",
  [CAPABILITIES.CAMPAIGNS_RENDER]: "capabilityDescriptionCampaignsRender",
  [CAPABILITIES.CAMPAIGNS_APPROVE]: "capabilityDescriptionCampaignsApprove",
  [CAPABILITIES.CAMPAIGNS_SEND]: "capabilityDescriptionCampaignsSend",
  [CAPABILITIES.EVENT_MANAGE]: "capabilityDescriptionEventManage",
  [CAPABILITIES.VENUE_MANAGE]: "capabilityDescriptionVenueManage",
  [CAPABILITIES.WALLET_MANAGE]: "capabilityDescriptionWalletManage",
  [CAPABILITIES.PRESENCE_MANAGE]: "capabilityDescriptionPresenceManage",
  [CAPABILITIES.NOTIFICATIONS_SEND]: "capabilityDescriptionNotificationsSend",
  [CAPABILITIES.AUDIT_READ]: "capabilityDescriptionAuditRead",
  [CAPABILITIES.EXPORTS_RUN]: "capabilityDescriptionExportsRun",
};

/** In menu order. */
const GROUP_LABEL_KEYS = [
  "helpDeskTitle",
  "workspaceApplications",
  "workspaceProjects",
  "workspaceLiveJudging",
  "workspaceLogistics",
  "workspaceProgramme",
  "workspaceSponsors",
  "workspaceEventSetup",
  "workspaceAccessAudit",
] as const satisfies readonly MessageKey[];

const CAPABILITY_GROUPS: Record<Capability, (typeof GROUP_LABEL_KEYS)[number]> = {
  [CAPABILITIES.HELPDESK_OFFER]: "helpDeskTitle",
  [CAPABILITIES.HELPDESK_REQUEST]: "helpDeskTitle",
  [CAPABILITIES.HELPDESK_COVERAGE]: "helpDeskTitle",
  [CAPABILITIES.HELPDESK_MANAGE]: "helpDeskTitle",
  [CAPABILITIES.APPLICATIONS_MANAGE]: "workspaceApplications",
  [CAPABILITIES.APPLICATIONS_REVIEW]: "workspaceApplications",
  [CAPABILITIES.APPLICATIONS_DECIDE]: "workspaceApplications",
  [CAPABILITIES.APPLICATIONS_CONFIRM_OVERRIDE]: "workspaceApplications",
  [CAPABILITIES.APPLICATIONS_EDIT_RESPONSE]: "workspaceApplications",
  [CAPABILITIES.PROJECTS_READ]: "workspaceProjects",
  [CAPABILITIES.PROJECTS_EDIT]: "workspaceProjects",
  [CAPABILITIES.QUEUE_STATUS]: "workspaceLiveJudging",
  [CAPABILITIES.QUEUE_OPERATE]: "workspaceLiveJudging",
  [CAPABILITIES.QUEUE_ADMIN]: "workspaceLiveJudging",
  [CAPABILITIES.JUDGE_PANEL]: "workspaceLiveJudging",
  [CAPABILITIES.JUDGING_EXPORT]: "workspaceLiveJudging",
  [CAPABILITIES.ACCREDIT_SCAN]: "workspaceLogistics",
  [CAPABILITIES.PRESENCE_SCAN]: "workspaceLogistics",
  [CAPABILITIES.ACTIVITY_SCAN]: "workspaceLogistics",
  [CAPABILITIES.LOGISTICS_STATS]: "workspaceLogistics",
  [CAPABILITIES.STATISTICS_MANAGE]: "workspaceLogistics",
  [CAPABILITIES.MEAL_PLANS_EXPORT]: "workspaceLogistics",
  [CAPABILITIES.MEAL_PLANS_MANAGE]: "workspaceLogistics",
  [CAPABILITIES.SCHEDULE_READ]: "workspaceProgramme",
  [CAPABILITIES.SCHEDULE_MANAGE]: "workspaceProgramme",
  [CAPABILITIES.ANNOUNCEMENTS_MANAGE]: "workspaceProgramme",
  [CAPABILITIES.TV_CONTROL]: "workspaceProgramme",
  [CAPABILITIES.CAMPAIGNS_READ]: "workspaceProgramme",
  [CAPABILITIES.CAMPAIGNS_WRITE]: "workspaceProgramme",
  [CAPABILITIES.CAMPAIGNS_RENDER]: "workspaceProgramme",
  [CAPABILITIES.CAMPAIGNS_APPROVE]: "workspaceProgramme",
  [CAPABILITIES.CAMPAIGNS_SEND]: "workspaceProgramme",
  [CAPABILITIES.SPONSORS_MANAGE]: "workspaceSponsors",
  [CAPABILITIES.CHALLENGES_MANAGE]: "workspaceSponsors",
  [CAPABILITIES.EVENT_MANAGE]: "workspaceEventSetup",
  [CAPABILITIES.VENUE_MANAGE]: "workspaceEventSetup",
  [CAPABILITIES.WALLET_MANAGE]: "workspaceEventSetup",
  [CAPABILITIES.PRESENCE_MANAGE]: "workspaceEventSetup",
  [CAPABILITIES.INVITES_MANAGE]: "workspaceEventSetup",
  [CAPABILITIES.INTOLERANCES_MANAGE]: "workspaceEventSetup",
  [CAPABILITIES.ADMIN_ALL]: "workspaceAccessAudit",
  [CAPABILITIES.USERS_READ]: "workspaceAccessAudit",
  [CAPABILITIES.USERS_WRITE]: "workspaceAccessAudit",
  [CAPABILITIES.PERMISSIONS_MANAGE]: "workspaceAccessAudit",
  [CAPABILITIES.NOTIFICATIONS_SEND]: "workspaceAccessAudit",
  [CAPABILITIES.AUDIT_READ]: "workspaceAccessAudit",
  [CAPABILITIES.EXPORTS_RUN]: "workspaceAccessAudit",
};

/** "" for a capability no longer in the catalog. */
export function capabilityTitle(cap: string, t: Translate): string {
  const key = (CAPABILITY_DESCRIPTION_KEYS as Partial<Record<string, MessageKey>>)[cap];
  return key ? t(key) : "";
}

export interface CapabilityGroupEntry {
  label: MessageKey;
  capabilities: Capability[];
}

export function capabilityGroups(): CapabilityGroupEntry[] {
  return GROUP_LABEL_KEYS.map((label) => ({
    label,
    capabilities: ALL_CAPABILITIES.filter((cap) => CAPABILITY_GROUPS[cap] === label),
  }));
}

export function filterCapabilityGroups(query: string, t: Translate): CapabilityGroupEntry[] {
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
