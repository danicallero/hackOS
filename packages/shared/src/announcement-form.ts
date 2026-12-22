import type { Language } from "./locale.js";
export type AnnouncementChannel = "in_app" | "email" | "push";
export type AnnouncementScreenPlacement = "none" | "embedded" | "fullscreen";
export type AnnouncementTranslations = Partial<Record<Language, { title: string; body: string }>>;
export interface AnnouncementInput {
  title: string;
  body: string;
  translations: AnnouncementTranslations;
  notifyUsers: boolean;
  screenPlacement: AnnouncementScreenPlacement;
  publishAt: string | null;
  expiresAt: string | null;
  roleIds: number[];
  intoleranceIds: number[];
  channels: AnnouncementChannel[];
  recipientUserIds: number[];
}

export type AnnouncementFormValues = Omit<AnnouncementInput, "translations"> & {
  translations: Record<Language, { title: string; body: string }>;
};

export interface AnnouncementFormSource {
  title: string;
  body: string;
  translations?: AnnouncementTranslations | null;
  notify_users: boolean;
  screen_placement: AnnouncementScreenPlacement;
  publish_at: string | null;
  expires_at: string | null;
  role_ids?: number[];
  intolerance_ids?: number[];
  channels?: AnnouncementChannel[];
  recipients?: { id: number }[];
}
export function announcementToForm(a: AnnouncementFormSource): AnnouncementFormValues {
  return {
    title: a.title,
    body: a.body,
    translations: {
      es: a.translations?.es ?? { title: a.title, body: a.body },
      gl: a.translations?.gl ?? { title: "", body: "" },
      en: a.translations?.en ?? { title: "", body: "" },
    },
    notifyUsers: a.notify_users,
    screenPlacement: a.screen_placement,
    publishAt: a.publish_at,
    expiresAt: a.expires_at,
    roleIds: a.role_ids ?? [],
    intoleranceIds: a.intolerance_ids ?? [],
    channels: a.channels ?? ["in_app", "email", "push"],
    recipientUserIds: (a.recipients ?? []).map((r) => r.id),
  };
}
export function emptyAnnouncementForm(): AnnouncementFormValues {
  return {
    title: "",
    body: "",
    translations: {
      es: { title: "", body: "" },
      gl: { title: "", body: "" },
      en: { title: "", body: "" },
    },
    notifyUsers: true,
    screenPlacement: "none",
    publishAt: null,
    expiresAt: null,
    roleIds: [],
    intoleranceIds: [],
    channels: ["in_app", "email", "push"],
    recipientUserIds: [],
  };
}

export type TargetingMode = "everyone" | "roles" | "specific";
export function targetingModeOf(values: AnnouncementInput): TargetingMode {
  if (values.recipientUserIds.length > 0) return "specific";
  if (values.roleIds.length > 0 || values.intoleranceIds.length > 0) return "roles";
  return "everyone";
}

export type AnnouncementDestinationProblem = "destination" | "channel" | "audience";

/** H50: the API reads an empty role or person selection as everyone, so it blocks saving. */
export function announcementDestinationProblem(
  values: AnnouncementInput,
  mode: TargetingMode,
): AnnouncementDestinationProblem | null {
  if (!values.notifyUsers) return values.screenPlacement === "none" ? "destination" : null;
  if (values.channels.length === 0) return "channel";
  if (mode === "roles" && values.roleIds.length + values.intoleranceIds.length === 0)
    return "audience";
  if (mode === "specific" && values.recipientUserIds.length === 0) return "audience";
  return null;
}

/** H50: announcements saved before a destination was required. */
export function announcementLacksDestination(
  a: Pick<AnnouncementFormSource, "notify_users" | "screen_placement">,
): boolean {
  return !a.notify_users && a.screen_placement === "none";
}

type DestinationKey =
  | "announcementDestinations"
  | "announcementDestinationNotify"
  | "announcementDestinationScreens"
  | "announcementAudienceEveryone"
  | "announcementAudienceRoles"
  | "announcementAudienceIntolerances"
  | "announcementAudienceRolesIntolerances"
  | "announcementAudiencePeople_one"
  | "announcementAudiencePeople_other"
  | "announcementNeedsDestination"
  | "announcementNeedsChannel"
  | "announcementNeedsAudience";

/** H50: the sentence shown before saving, naming only the chosen destinations. */
export function announcementDestinationText(
  values: AnnouncementInput,
  mode: TargetingMode,
  names: { roles: string[]; intolerances: string[] },
  t: (key: DestinationKey, vars?: Record<string, string>) => string,
): string {
  const problem = announcementDestinationProblem(values, mode);
  if (problem === "destination") return t("announcementNeedsDestination");
  if (problem === "channel") return t("announcementNeedsChannel");
  if (problem === "audience") return t("announcementNeedsAudience");

  const audience = () => {
    if (mode === "specific") {
      const count = values.recipientUserIds.length;
      return t(
        count === 1 ? "announcementAudiencePeople_one" : "announcementAudiencePeople_other",
        {
          count: String(count),
        },
      );
    }
    const roles = names.roles.join(", ");
    const intolerances = names.intolerances.join(", ");
    if (values.roleIds.length > 0 && values.intoleranceIds.length > 0)
      return t("announcementAudienceRolesIntolerances", { roles, intolerances });
    if (values.roleIds.length > 0) return t("announcementAudienceRoles", { roles });
    if (values.intoleranceIds.length > 0)
      return t("announcementAudienceIntolerances", { intolerances });
    return t("announcementAudienceEveryone");
  };

  const destinations: string[] = [];
  if (values.notifyUsers)
    destinations.push(t("announcementDestinationNotify", { audience: audience() }));
  if (values.screenPlacement !== "none") destinations.push(t("announcementDestinationScreens"));
  return t("announcementDestinations", { destinations: destinations.join(", ") });
}
