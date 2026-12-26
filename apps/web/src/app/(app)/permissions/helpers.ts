import { ALL_TRIGGER_EVENTS, TRIGGER_EVENTS } from "@hackos/shared/role-grant-triggers";
import type { MessageKey, Translate } from "@/lib/i18n";
import type { RoleGrantRule, RoleSummary, RoleTemplate, UserListItem } from "@/lib/types";

export { ALL_TRIGGER_EVENTS };

/** H8 */
const TRIGGER_EVENT_LABEL_KEYS: Record<string, MessageKey> = {
  [TRIGGER_EVENTS.SPONSOR_ENTERPRISE_LINKED]: "triggerEventSponsorEnterpriseLinked",
  [TRIGGER_EVENTS.SPONSOR_ENTERPRISE_UNLINKED]: "triggerEventSponsorEnterpriseUnlinked",
  [TRIGGER_EVENTS.JUDGE_ENTERPRISE_ASSIGNED]: "triggerEventJudgeEnterpriseAssigned",
  [TRIGGER_EVENTS.JUDGE_ENTERPRISE_REMOVED]: "triggerEventJudgeEnterpriseRemoved",
};

export function triggerEventLabel(event: string, t: Translate): string {
  const key = TRIGGER_EVENT_LABEL_KEYS[event];
  return key ? t(key) : event;
}

/** H8, H28: restoring a role returns its members, but Wallet passes voided meanwhile stay void. */
export function deletingRoleIsReversible(
  role: Pick<RoleSummary, "eventAccess" | "memberIds">,
): boolean {
  return !role.eventAccess || role.memberIds.length === 0;
}

/** H8: `sourceRoleId` triggers have no registry entry because the role is the parameter. */
export function ruleTriggerLabel(
  rule: Pick<RoleGrantRule, "triggerEvent" | "sourceRoleId" | "sourceRoleName">,
  t: Translate,
): string {
  if (rule.sourceRoleId !== null) {
    return t("triggerSourceRoleAssigned", { roleName: rule.sourceRoleName ?? "" });
  }
  return triggerEventLabel(rule.triggerEvent ?? "", t);
}

const TEMPLATE_COPY_KEYS: Record<string, { name: MessageKey; description: MessageKey }> = {
  platformadministrator: {
    name: "permissionTemplatePlatformAdministrator",
    description: "permissionTemplatePlatformAdministratorDescription",
  },
  accessadministrator: {
    name: "permissionTemplateAccessAdministrator",
    description: "permissionTemplateAccessAdministratorDescription",
  },
  applicationbuilder: {
    name: "permissionTemplateApplicationBuilder",
    description: "permissionTemplateApplicationBuilderDescription",
  },
  applicationreviewer: {
    name: "permissionTemplateApplicationReviewer",
    description: "permissionTemplateApplicationReviewerDescription",
  },
  applicationdecisions: {
    name: "permissionTemplateApplicationDecisions",
    description: "permissionTemplateApplicationDecisionsDescription",
  },
  applicationsupervisor: {
    name: "permissionTemplateApplicationSupervisor",
    description: "permissionTemplateApplicationSupervisorDescription",
  },
  projectoperator: {
    name: "permissionTemplateProjectOperator",
    description: "permissionTemplateProjectOperatorDescription",
  },
  queueoperator: {
    name: "permissionTemplateQueueOperator",
    description: "permissionTemplateQueueOperatorDescription",
  },
  judgingadministrator: {
    name: "permissionTemplateJudgingAdministrator",
    description: "permissionTemplateJudgingAdministratorDescription",
  },
  accreditationstation: {
    name: "permissionTemplateAccreditationStation",
    description: "permissionTemplateAccreditationStationDescription",
  },
  presencestation: {
    name: "permissionTemplatePresenceStation",
    description: "permissionTemplatePresenceStationDescription",
  },
  activityandmealstation: {
    name: "permissionTemplateActivityAndMealStation",
    description: "permissionTemplateActivityAndMealStationDescription",
  },
  logisticssupervisor: {
    name: "permissionTemplateLogisticsSupervisor",
    description: "permissionTemplateLogisticsSupervisorDescription",
  },
  programmemanager: {
    name: "permissionTemplateProgrammeManager",
    description: "permissionTemplateProgrammeManagerDescription",
  },
  tvoperator: {
    name: "permissionTemplateTvOperator",
    description: "permissionTemplateTvOperatorDescription",
  },
  sponsoradministrator: {
    name: "permissionTemplateSponsorAdministrator",
    description: "permissionTemplateSponsorAdministratorDescription",
  },
  communicationsmanager: {
    name: "permissionTemplateCommunicationsManager",
    description: "permissionTemplateCommunicationsManagerDescription",
  },
  dataauditor: {
    name: "permissionTemplateDataAuditor",
    description: "permissionTemplateDataAuditorDescription",
  },
  contentlibrarymanager: {
    name: "permissionTemplateContentLibraryManager",
    description: "permissionTemplateContentLibraryManagerDescription",
  },
};

/**
 * Labels are local so the API contract stays key-only; backend keys may use dashes, underscores
 * or colons.
 */
function templateCopyKeys(templateKey: string) {
  return TEMPLATE_COPY_KEYS[templateKey.replaceAll(/[^a-z]/gi, "").toLowerCase()] ?? null;
}

type TemplateCopy = Pick<RoleTemplate, "labelKey" | "descriptionKey">;

export function permissionTemplateName(template: TemplateCopy | string, t: Translate): string {
  if (typeof template !== "string") return t(template.labelKey);
  const keys = templateCopyKeys(template);
  return keys ? t(keys.name) : t("permissionTemplate");
}

export function permissionTemplateDescription(
  template: TemplateCopy | string,
  t: Translate,
): string {
  if (typeof template !== "string") return t(template.descriptionKey);
  const keys = templateCopyKeys(template);
  return keys ? t(keys.description) : t("permissionTemplateDescription");
}

/** The API only permits an existing wildcard holder to create or reset this template. */
export function templateRequiresWildcardAuthority(template: Pick<RoleTemplate, "capabilities">) {
  return template.capabilities.includes("*");
}

export function userDisplayName(
  user: Pick<UserListItem, "id" | "name" | "surname" | "email">,
  t: Translate,
): string {
  const full = [user.name, user.surname].filter(Boolean).join(" ").trim();
  return full || user.email || t("userNumberFallback", { id: user.id });
}

/** For an `AvatarStack`; someone missing from the directory is told by number. */
export function rolePerson(id: number, users: Map<number, UserListItem>, t: Translate) {
  const user = users.get(id);
  return {
    key: id,
    userId: id,
    name: user ? userDisplayName(user, t) : t("userNumberFallback", { id }),
    image: user?.image ?? null,
  };
}
