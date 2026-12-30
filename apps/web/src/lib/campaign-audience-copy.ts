import type {
  CampaignAudienceGroup,
  CampaignAudienceOptions,
  CampaignAudienceRange,
} from "@hackos/shared/campaign-audience";
import type { CampaignSendLeftOutReason } from "@hackos/shared/campaigns";
import type { AttendanceKind } from "@hackos/shared/onboarding";
import { applicationStatusLabel } from "@/lib/application-workflow";
import { type AudienceGroupType, type GroupFlaw, groupMax } from "@/lib/campaign-audience";
import type { MessageKey, Translate } from "@/lib/i18n";

export const AUDIENCE_GROUP: Record<AudienceGroupType, MessageKey> = {
  access: "campaignAudience_access",
  place: "campaignAudience_place",
  attendance: "campaignAudience_attendance",
  application: "campaignAudience_application",
  applied: "campaignAudience_applied",
  role: "campaignAudience_role",
  sponsor_company: "campaignAudience_sponsor_company",
  checked_in: "campaignAudience_checked_in",
  people: "campaignAudience_people",
};

export const ATTENDANCE_KIND: Record<AttendanceKind, MessageKey> = {
  participant: "onboardingKindParticipant",
  mentor: "onboardingKindMentor",
  sponsor: "onboardingKindSponsor",
  staff: "onboardingKindStaff",
};

export const leftOutText = (reason: CampaignSendLeftOutReason, t: Translate): string =>
  t(`campaignLeftOut_${reason}`);

export const rangeText = ({ from, to }: CampaignAudienceRange, t: Translate): string =>
  t("campaignAudienceRange", { from, to });

export const groupFlawText = (
  flaw: GroupFlaw,
  group: CampaignAudienceGroup,
  t: Translate,
): string =>
  flaw === "empty"
    ? t("campaignAudienceGroupEmpty")
    : t("campaignAudienceGroupTooMany", { max: groupMax(group) });

/** Chosen before it was hidden or deleted, it still has to be seen to be taken away. */
export const optionName = (options: { id: number; name: string }[], id: number, t: Translate) =>
  options.find((option) => option.id === id)?.name ?? t("campaignAudienceGone");

export const editionName = (
  { edition, pastEditions }: CampaignAudienceOptions,
  eventKey: string,
  t: Translate,
) =>
  [edition, ...pastEditions].find((option) => option.eventKey === eventKey)?.name ??
  t("campaignAudienceGone");

function groupValues(
  group: CampaignAudienceGroup,
  options: CampaignAudienceOptions,
  t: Translate,
): string[] {
  const { applications, roles } = options;
  const editions = (chosen: string[] = []) =>
    chosen.length > 0 ? [chosen.map((key) => editionName(options, key, t)).join(", ")] : [];
  switch (group.type) {
    case "attendance":
      return [
        group.kinds.map((kind) => t(ATTENDANCE_KIND[kind])).join(", "),
        ...editions(group.editions),
      ];
    case "checked_in":
      return editions(group.editions);
    case "application":
      return [
        group.applicationIds.map((id) => optionName(applications, id, t)).join(", "),
        group.statuses.map((status) => applicationStatusLabel(status, t)).join(", "),
      ];
    case "role":
      return [group.roleIds.map((id) => optionName(roles, id, t)).join(", ")];
    case "people":
      return [t("campaignAudiencePeople", { count: group.userIds.length })];
    default:
      return [];
  }
}

/** A group and what it is made of, to read. */
export function groupText(
  group: CampaignAudienceGroup,
  options: CampaignAudienceOptions,
  t: Translate,
): string {
  const values = groupValues(group, options, t);
  const name = t(AUDIENCE_GROUP[group.type]);
  return values.length > 0 ? `${name}: ${values.join("; ")}` : name;
}
