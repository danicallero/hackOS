import type { MessageKey } from "@/lib/i18n";
import { canOfferHelp } from "@/lib/mentor-profile";
import type { Me } from "@/lib/types";

export type ProfileTabId =
  | "attendance"
  | "preferences"
  | "public"
  | "mentoring"
  | "wallet"
  | "account"
  | "danger";

export type ProfileSectionId =
  | "personal"
  | "prefs"
  | "public"
  | "mentor"
  | "share"
  | "rsvp"
  | "passes"
  | "certificates"
  | "security"
  | "devices"
  | "roles"
  | "legal"
  | "danger";

export interface SectionDef {
  id: ProfileSectionId;
  /** Omitted when the page's section heading already names it. */
  title?: MessageKey;
}

export interface TabDef {
  id: ProfileTabId;
  title: MessageKey;
  sections: SectionDef[];
}

const TABS: TabDef[] = [
  {
    id: "public",
    title: "publicProfileTitle",
    sections: [{ id: "public" }],
  },
  {
    id: "mentoring",
    title: "profileMentoringTitle",
    sections: [{ id: "mentor" }],
  },
  {
    id: "attendance",
    title: "profileRsvpTitle",
    sections: [{ id: "rsvp" }],
  },
  {
    id: "wallet",
    title: "wallet",
    sections: [
      { id: "passes" },
      { id: "share", title: "onboardingStepShare" },
      { id: "certificates", title: "certificates" },
    ],
  },
  {
    id: "preferences",
    title: "preferences",
    sections: [{ id: "prefs" }],
  },
  {
    id: "account",
    title: "accountTitle",
    sections: [
      { id: "personal" },
      { id: "security", title: "profileSecurityTitle" },
      { id: "devices", title: "activeDevicesTitle" },
      { id: "roles", title: "rolesTitle" },
      { id: "legal", title: "legalTitle" },
    ],
  },
  {
    id: "danger",
    title: "dangerZone",
    sections: [{ id: "danger" }],
  },
];

/**
 * The settings sections (`?tab=`) and the parts each holds for this account. Passes follow the personal nav's
 * rule (hidden for pure applicants); certificates and the public profile need
 * current event access, as their APIs do (#934, #1083). A section with no
 * part left is dropped. The help desk section follows the API's helper
 * eligibility, so an accepted mentor can prepare it before confirmation,
 * without event access (H61).
 */
export function visibleProfileTabs(
  me: Me,
  isPureApplicant: boolean,
  helperEligible = false,
): TabDef[] {
  const visible = (id: ProfileSectionId) => {
    switch (id) {
      case "passes":
        return !isPureApplicant;
      case "certificates":
      case "public":
        return me.hasEventAccess;
      case "mentor":
        return (me.hasEventAccess && canOfferHelp(me)) || helperEligible;
      case "share":
        return me.hasEventAccess;
      case "rsvp":
        return me.hasEventAccess;
      case "roles":
        return me.roles.length > 0;
      default:
        return true;
    }
  };
  return TABS.map((tab) => ({
    ...tab,
    sections: tab.sections.filter((s) => visible(s.id)),
  })).filter((tab) => tab.sections.length > 0);
}
