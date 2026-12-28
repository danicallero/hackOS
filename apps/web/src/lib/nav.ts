import { CAPABILITIES, type Capability } from "@hackos/shared/capabilities";
import { TRANSLATION_CAPABILITIES } from "@hackos/shared/translation";
import type { Icon as PhosphorIcon } from "@phosphor-icons/react";
import { AddressBookIcon } from "@phosphor-icons/react/dist/ssr/AddressBook";
import { BellIcon } from "@phosphor-icons/react/dist/ssr/Bell";
import { BooksIcon } from "@phosphor-icons/react/dist/ssr/Books";
import { BrainIcon } from "@phosphor-icons/react/dist/ssr/Brain";
import { BroadcastIcon } from "@phosphor-icons/react/dist/ssr/Broadcast";
import { CalendarDotsIcon } from "@phosphor-icons/react/dist/ssr/CalendarDots";
import { ChartBarIcon } from "@phosphor-icons/react/dist/ssr/ChartBar";
import { ClipboardTextIcon } from "@phosphor-icons/react/dist/ssr/ClipboardText";
import { DiscordLogoIcon } from "@phosphor-icons/react/dist/ssr/DiscordLogo";
import { EnvelopeSimpleIcon } from "@phosphor-icons/react/dist/ssr/EnvelopeSimple";
import { FileTextIcon } from "@phosphor-icons/react/dist/ssr/FileText";
import { FlagIcon } from "@phosphor-icons/react/dist/ssr/Flag";
import { FolderSimpleIcon } from "@phosphor-icons/react/dist/ssr/FolderSimple";
import { GavelIcon } from "@phosphor-icons/react/dist/ssr/Gavel";
import { GearSixIcon } from "@phosphor-icons/react/dist/ssr/GearSix";
import { HouseIcon } from "@phosphor-icons/react/dist/ssr/House";
import { ListNumbersIcon } from "@phosphor-icons/react/dist/ssr/ListNumbers";
import { LogIcon } from "@phosphor-icons/react/dist/ssr/Log";
import { MapPinIcon } from "@phosphor-icons/react/dist/ssr/MapPin";
import { MegaphoneIcon } from "@phosphor-icons/react/dist/ssr/Megaphone";
import { PackageIcon } from "@phosphor-icons/react/dist/ssr/Package";
import { PaletteIcon } from "@phosphor-icons/react/dist/ssr/Palette";
import { QuestionIcon } from "@phosphor-icons/react/dist/ssr/Question";
import { SealCheckIcon } from "@phosphor-icons/react/dist/ssr/SealCheck";
import { ShieldCheckIcon } from "@phosphor-icons/react/dist/ssr/ShieldCheck";
import { TagIcon } from "@phosphor-icons/react/dist/ssr/Tag";
import { TelevisionSimpleIcon } from "@phosphor-icons/react/dist/ssr/TelevisionSimple";
import { TranslateIcon } from "@phosphor-icons/react/dist/ssr/Translate";
import { UserIcon } from "@phosphor-icons/react/dist/ssr/User";
import { UserCheckIcon } from "@phosphor-icons/react/dist/ssr/UserCheck";
import { UsersIcon } from "@phosphor-icons/react/dist/ssr/Users";
import { WalletIcon } from "@phosphor-icons/react/dist/ssr/Wallet";
import { WarningIcon } from "@phosphor-icons/react/dist/ssr/Warning";
import { anyViewCapability, type ObjectView, PEOPLE_VIEWS, PROGRAMME_VIEWS } from "./object-views";
import { SPONSOR_LOGISTICS_VIEWS, sponsorLogisticsHref } from "./sponsor-logistics";

export interface NavItem {
  title: import("./i18n").MessageKey;
  /** Sidebar only; the page and quick search keep `title`. */
  navTitle?: import("./i18n").MessageKey;
  href: string;
  icon: PhosphorIcon;
  activePaths?: readonly string[];
  /** Omit = visible to all (H8/H55). */
  capability?: Capability;
  anyCapability?: Capability[];
  /** Association-based, not a capability (H55). */
  sponsorVisible?: boolean;
  /** Association-based: judge of at least one room (H55). */
  judgeVisible?: boolean;
  hideForPureApplicant?: boolean;
  /** H18: hidden from people without a place while the gallery will not open to them. */
  hideWithoutGallery?: boolean;
  /**
   * Hidden from a sponsor representative unless they also have one of their
   * own: their company's projects and the gallery are in the Projects
   * workspace (H55).
   */
  hideForSponsorRepWithout?: "project";
  /** Statistics access is a dynamic ACL, not a global capability. */
  statisticsVisible?: boolean;
  /** `?tab=` views; each needs its own gate and its parent's. */
  subItems?: NavItem[];
  /** The view that contains this section or action. */
  via?: import("./i18n").MessageKey;
}

/**
 * A work destination grouped by domain (audit §3.2: "coherent additive
 * workspaces" instead of a flat, globally-weighted destination list). Each
 * workspace is additive — a participant who also judges keeps their personal
 * queue and gains the Live judging workspace; nothing is removed to make
 * room for it (H55).
 */
interface Workspace {
  id: string;
  label: import("./i18n").MessageKey;
  items: NavItem[];
}

const COLLAPSED_GROUPS_KEY = "hackos-sidebar-collapsed";

/** Per account, per device. */
export function readCollapsedGroups(userId: number | null): string[] {
  if (typeof window === "undefined" || userId === null) return [];
  try {
    const stored = JSON.parse(
      window.localStorage.getItem(`${COLLAPSED_GROUPS_KEY}:${userId}`) ?? "[]",
    );
    return Array.isArray(stored) ? stored.filter((id) => typeof id === "string") : [];
  } catch {
    return [];
  }
}

export function writeCollapsedGroups(userId: number | null, ids: readonly string[]) {
  if (typeof window === "undefined" || userId === null) return;
  try {
    window.localStorage.setItem(`${COLLAPSED_GROUPS_KEY}:${userId}`, JSON.stringify(ids));
  } catch {
    // Storage disabled: the folding still works for this visit.
  }
}

export interface NavVisibilityContext {
  can: (capability: Capability) => boolean;
  canAny: (...capabilities: Capability[]) => boolean;
  /** H55 */
  isSponsorRep: boolean;
  /** H55 */
  isEnterpriseJudge: boolean;
  isPureApplicant: boolean;
  /** Includes being eligible to self-create one (#424). */
  hasProject: boolean;
  /** Open or scheduled to open (H17/H18). */
  hasGallery: boolean;
  hasStatisticsPanels?: boolean;
}

// Pure so capability combinations are testable without rendering the sidebar (H8/H55).
export function isNavItemVisible(item: NavItem, ctx: NavVisibilityContext): boolean {
  if (item.hideForPureApplicant && ctx.isPureApplicant) return false;
  if (item.hideWithoutGallery && ctx.isPureApplicant && !ctx.hasGallery) return false;
  if (ctx.isSponsorRep && item.hideForSponsorRepWithout === "project" && !ctx.hasProject)
    return false;
  if (item.sponsorVisible && ctx.isSponsorRep) return true;
  if (item.judgeVisible && ctx.isEnterpriseJudge) return true;
  if (item.statisticsVisible && ctx.hasStatisticsPanels) return true;
  if (item.capability) return ctx.can(item.capability);
  if (item.anyCapability) return ctx.canAny(...item.anyCapability);
  return true;
}

/** `null` for everyone but representatives; company managers keep the full list (H73). */
export type OwnCompanies = number | "several" | null;

// H73
export function ownCompanyPortalNavItem(item: NavItem, own: OwnCompanies): NavItem {
  if (item.href !== "/sponsor-logistics" || own === null) return item;
  if (own === "several")
    return {
      ...item,
      title: "myEnterprises",
      navTitle: undefined,
      href: "/sponsor-logistics?tab=company",
      activePaths: ["/sponsor-logistics", ...(item.activePaths ?? [])],
    };
  return {
    ...item,
    title: "myEnterprise",
    navTitle: undefined,
    href: "/sponsor-logistics?tab=company",
    activePaths: ["/sponsor-logistics", ...(item.activePaths ?? [])],
  };
}

// H73: a representative's companies are their own place, so they leave the Sponsors workspace.
export function withOwnCompany(personal: NavItem[], own: OwnCompanies): NavItem[] {
  const portal = WORKSPACES.flatMap((workspace) => workspace.items).find(
    (item) => item.href === "/sponsor-logistics",
  );
  if (own === null || !portal) return personal;
  const [home, ...rest] = personal;
  const company = ownCompanyPortalNavItem(portal, own);
  return home ? [home, company, ...rest] : [company];
}

/** Company and room access reads projects; only project staff manage them (H55). */
export function projectsTitle(manages: boolean): "manageProjects" | "projects" {
  return manages ? "manageProjects" : "projects";
}

export function projectsNavItem(item: NavItem, manages: boolean): NavItem {
  return item.href === "/projects" ? { ...item, title: projectsTitle(manages) } : item;
}

/** A pure applicant has no project, and /my-project would only bounce them (H17/H19). */
export function personalProjectsNavItem(item: NavItem, isPureApplicant: boolean): NavItem {
  return isPureApplicant && item.href === "/my-project"
    ? { ...item, href: "/gallery", activePaths: ["/my-project"] }
    : item;
}

export function isOwnCompanyMoved(item: NavItem, own: OwnCompanies): boolean {
  return own !== null && item.href === "/sponsor-logistics";
}

interface NavGroup {
  id: string;
  label: import("./i18n").MessageKey;
  items: NavItem[];
}

// #1182
export function visibleNavGroups(isVisible: (item: NavItem) => boolean): NavGroup[] {
  const groups: NavGroup[] = [
    { id: "personal", label: "navigationPersonal", items: PERSONAL_NAV },
    ...WORKSPACES,
  ];
  return groups
    .map((group) => ({
      id: group.id,
      label: group.label,
      items: group.items.filter(isVisible),
    }))
    .filter((group) => group.items.length > 0);
}

const sub = (
  title: NavItem["title"],
  href: string,
  icon: PhosphorIcon,
  gate: Pick<
    NavItem,
    "capability" | "anyCapability" | "sponsorVisible" | "hideForPureApplicant"
  > = {},
): NavItem => ({ title, href, icon, ...gate });

const SPONSOR_LOGISTICS_STAFF_CAPABILITIES = [
  ...new Set(SPONSOR_LOGISTICS_VIEWS.flatMap((view) => view.staff)),
];

/** `go` is the label QuickArrival looks for on the page; the gate is the view's. */
const deep = (
  view: NavItem | undefined,
  title: NavItem["title"],
  options: { go?: NavItem["title"]; click?: boolean } = {},
): NavItem => {
  if (!view) throw new Error(`Unknown view for "${title}"`);
  return {
    title,
    icon: view.icon,
    capability: view.capability,
    anyCapability: view.anyCapability,
    hideForPureApplicant: view.hideForPureApplicant,
    via: view.title,
    href: `${view.href}&go=${options.go ?? title}${options.click ? "&do=click" : ""}`,
  };
};

const EVENT_SETTINGS_TABS: NavItem[] = [
  sub("eventTitle", "/settings/event?tab=event", TagIcon, {
    capability: CAPABILITIES.EVENT_MANAGE,
  }),
  sub("venueSectionTitle", "/settings/event?tab=venue", MapPinIcon, {
    capability: CAPABILITIES.VENUE_MANAGE,
  }),
  sub("brandSettingsTitle", "/settings/event?tab=brand", PaletteIcon, {
    capability: CAPABILITIES.BRAND_MANAGE,
  }),
  sub("datesSettingsTitle", "/settings/event?tab=dates", CalendarDotsIcon, {
    anyCapability: [
      CAPABILITIES.EVENT_MANAGE,
      CAPABILITIES.PRESENCE_MANAGE,
      CAPABILITIES.QUEUE_ADMIN,
    ],
  }),
  sub("invitesSectionTitle", "/settings/event?tab=invites", EnvelopeSimpleIcon, {
    capability: CAPABILITIES.INVITES_MANAGE,
  }),
  sub("walletPassSectionTitle", "/settings/event?tab=wallet", WalletIcon, {
    capability: CAPABILITIES.WALLET_MANAGE,
  }),
  sub("attendanceSettingsTitle", "/settings/event?tab=certificates", SealCheckIcon, {
    capability: CAPABILITIES.PRESENCE_MANAGE,
  }),
  sub("notificationsAutomationTitle", "/settings/event?tab=notifications", BellIcon, {
    anyCapability: [CAPABILITIES.EVENT_MANAGE, CAPABILITIES.QUEUE_ADMIN],
  }),
  sub("discord", "/settings/event?tab=discord", DiscordLogoIcon, {
    capability: CAPABILITIES.EVENT_MANAGE,
  }),
  sub("dangerZone", "/settings/event?tab=danger", WarningIcon, {
    capability: CAPABILITIES.ADMIN_ALL,
  }),
];

interface SubDestination {
  item: NavItem;
  parent: NavItem;
  groupId: string;
}

// #1182
export function visibleSubDestinations(isVisible: (item: NavItem) => boolean): SubDestination[] {
  return visibleNavGroups(isVisible).flatMap((group) =>
    group.items.flatMap((parent) =>
      (parent.subItems ?? [])
        .filter((item) => isVisible(item))
        .map((item) => ({ item, parent, groupId: group.id })),
    ),
  );
}

const inEventTab = (tab: string) => EVENT_SETTINGS_TABS.find((i) => i.href.endsWith(`tab=${tab}`));

const eventPart =
  (tab: string, capability: Capability) =>
  (title: NavItem["title"]): NavItem => ({
    ...deep(inEventTab(tab), title),
    capability,
    anyCapability: undefined,
  });
const eventDate = (capability: Capability) => eventPart("dates", capability);

const EVENT_SETTINGS_VIEWS: NavItem[] = [
  sub("presencePolicyTitle", "/settings/event?tab=certificates&view=presence", UserCheckIcon, {
    capability: CAPABILITIES.PRESENCE_MANAGE,
  }),
];

/** Reached only from the Projects gear (H19). */
const PROJECT_RULES_VIEW = sub(
  "projectParticipationTitle",
  "/projects/settings?tab=rules",
  FolderSimpleIcon,
  { anyCapability: [CAPABILITIES.EVENT_MANAGE, CAPABILITIES.PROJECTS_EDIT] },
);
const projectRule = (title: NavItem["title"]): NavItem => ({
  ...deep(PROJECT_RULES_VIEW, title),
  capability: CAPABILITIES.EVENT_MANAGE,
  anyCapability: undefined,
});
const PROJECT_SETTINGS_SUBITEMS: NavItem[] = [
  PROJECT_RULES_VIEW,
  sub("projectFormTitle", "/projects/settings?tab=form", FileTextIcon, {
    capability: CAPABILITIES.PROJECTS_EDIT,
  }),
  projectRule("projectDraftVisibilityLabel"),
  projectRule("projectGalleryAudienceLabel"),
  projectRule("projectGithubRequired"),
  projectRule("projectMaxTeamSize"),
];

const EVENT_SETTINGS_SUBITEMS: NavItem[] = [
  ...EVENT_SETTINGS_TABS,
  ...EVENT_SETTINGS_VIEWS,
  eventPart("notifications", CAPABILITIES.QUEUE_ADMIN)("judgingAlertsTitle"),
  eventPart("notifications", CAPABILITIES.EVENT_MANAGE)("liveActivitiesTitle"),
  ...(
    [
      "eventReminderTitle",
      "eventStartsLabel",
      "hackingStartsLabel",
      "projectDraftsOpenAtLabel",
      "hackingEndsLabel",
      "projectSubmissionsCloseAtLabel",
      "projectGalleryOpensAtLabel",
      "eventEndsLabel",
      "countdownToStartLabel",
    ] as const
  ).map(eventDate(CAPABILITIES.EVENT_MANAGE)),
  ...(["judgingStartsLabel", "judgingEndsLabel", "judgingRestMinutes"] as const).map(
    eventDate(CAPABILITIES.QUEUE_ADMIN),
  ),
  eventDate(CAPABILITIES.PRESENCE_MANAGE)("automaticEntryTime"),
  deep(inEventTab("event"), "name"),
  deep(inEventTab("event"), "taglineLabel"),
  deep(inEventTab("event"), "timezoneLabel"),
  deep(inEventTab("venue"), "venueNameLabel"),
  deep(inEventTab("venue"), "venueLatitudeLabel"),
  deep(inEventTab("venue"), "venueLongitudeLabel"),
  deep(inEventTab("venue"), "venueWifiSectionTitle"),
  deep(inEventTab("venue"), "networkNameLabel"),
  deep(EVENT_SETTINGS_VIEWS[0], "certaintyWindow"),
  deep(inEventTab("invites"), "invitesSponsorsGroup"),
  deep(inEventTab("invites"), "requireDietaryLabel"),
  deep(inEventTab("invites"), "requireDietaryLabel"),
  deep(inEventTab("invites"), "requireShirtSizeLabel"),
  deep(inEventTab("wallet"), "walletAppearanceTitle"),
  deep(inEventTab("wallet"), "walletAppleDetailsTitle"),
  deep(inEventTab("wallet"), "walletGoogleDetailsTitle"),
  deep(inEventTab("wallet"), "walletAppleArtworkTitle"),
  deep(inEventTab("wallet"), "walletGoogleArtworkTitle"),
  deep(inEventTab("wallet"), "walletDeliveryTitle"),
  deep(inEventTab("certificates"), "certificateIssuerName"),
  deep(inEventTab("certificates"), "certificateAutomaticIssue"),
  deep(inEventTab("certificates"), "certificateMinConfirmedHours"),
  deep(inEventTab("certificates"), "certificateMinReviewHours"),
  deep(inEventTab("certificates"), "certificatePolicyAwardHours"),
  eventPart("notifications", CAPABILITIES.EVENT_MANAGE)("liveActivitiesMaxConcurrent"),
  deep(inEventTab("danger"), "resetJudgingDataTitle"),
];

const profileTab = (id: string) => PROFILE_TABS.find((i) => i.href.endsWith(`tab=${id}`));
const PROFILE_TABS: NavItem[] = [
  sub("publicProfileTitle", "/settings/profile?tab=public", UserIcon, {
    hideForPureApplicant: true,
  }),
  sub("wallet", "/settings/profile?tab=wallet", WalletIcon, { hideForPureApplicant: true }),
  sub("accountTitle", "/settings/profile?tab=account", UserIcon),
];
const PROFILE_SUBITEMS: NavItem[] = [
  ...PROFILE_TABS,
  deep(profileTab("account"), "emailAddressTitle"),
  // Opens the dialog on arrival: the row's own button.
  deep(profileTab("account"), "changePassword", { click: true }),
  deep(profileTab("account"), "rolesTitle"),
  deep(profileTab("account"), "dangerZone"),
  deep(profileTab("account"), "deleteMyAccount"),
  deep(profileTab("wallet"), "certificates"),
];

// Capability-independent: every authenticated account has these.
export const PERSONAL_NAV: NavItem[] = [
  {
    title: "home",
    href: "/event",
    icon: HouseIcon,
    activePaths: ["/timetable", "/inbox", "/challenge"],
  },
  {
    title: "helpDeskTitle",
    navTitle: "navHelpDesk",
    href: "/help-desk",
    icon: QuestionIcon,
    anyCapability: [
      CAPABILITIES.HELPDESK_REQUEST,
      CAPABILITIES.HELPDESK_OFFER,
      CAPABILITIES.HELPDESK_COVERAGE,
    ],
  },
  // H19
  {
    title: "projects",
    href: "/my-project",
    icon: FolderSimpleIcon,
    activePaths: ["/gallery"],
    hideWithoutGallery: true,
    hideForSponsorRepWithout: "project",
  },
  // #935: like the API, the diary needs current event access only.
  {
    title: "diary",
    href: "/people",
    icon: AddressBookIcon,
    activePaths: ["/companies"],
    hideForPureApplicant: true,
  },
  // H12-H15: everyone can apply; a sponsor representative attends through their company.
  {
    title: "myApplications",
    navTitle: "navMyApplications",
    href: "/my-applications",
    icon: FileTextIcon,
  },
  {
    title: "myProfile",
    navTitle: "navProfile",
    href: "/settings/profile",
    icon: UserIcon,
    subItems: PROFILE_SUBITEMS,
  },
];

// A workspace shows whenever at least one of its items does.
const viewItems = (views: readonly ObjectView[], icon: PhosphorIcon): NavItem[] =>
  views.map((view) => sub(view.title, view.href, icon, { anyCapability: view.anyCapability }));

/** The same tree for every role, trimmed by capability (H8). */
export const WORKSPACES: Workspace[] = [
  {
    id: "overview",
    label: "logisticsOverview",
    items: [
      {
        title: "logisticsStats",
        href: "/logistics/stats",
        icon: ChartBarIcon,
        anyCapability: [CAPABILITIES.LOGISTICS_STATS, CAPABILITIES.STATISTICS_MANAGE],
        statisticsVisible: true,
      },
    ],
  },
  {
    id: "people",
    label: "workspaceParticipation",
    items: [
      {
        title: "users",
        href: "/users",
        icon: UsersIcon,
        activePaths: ["/certificates"],
        anyCapability: anyViewCapability(PEOPLE_VIEWS),
        subItems: viewItems(PEOPLE_VIEWS, UsersIcon),
      },
      {
        title: "applications",
        href: "/applications",
        icon: ClipboardTextIcon,
        anyCapability: [
          CAPABILITIES.APPLICATIONS_REVIEW,
          CAPABILITIES.APPLICATIONS_MANAGE,
          CAPABILITIES.APPLICATIONS_DECIDE,
        ],
      },
      {
        // H8/H55: the API scopes GET /api/repos by challenge for room judges and sponsor reps.
        // judge:panel alone opens nothing: the page admits room judges only.
        title: "manageProjects",
        href: "/projects",
        icon: FolderSimpleIcon,
        anyCapability: [CAPABILITIES.PROJECTS_READ, CAPABILITIES.PROJECTS_EDIT],
        sponsorVisible: true,
        judgeVisible: true,
        activePaths: ["/projects/settings"],
        subItems: PROJECT_SETTINGS_SUBITEMS,
      },
    ],
  },
  {
    id: "companies",
    label: "workspaceCompanies",
    items: [
      {
        // The portal scopes staff views by capability and rep views by company.
        title: "sponsorLogistics",
        navTitle: "navCompanyPortal",
        href: "/sponsor-logistics",
        icon: PackageIcon,
        activePaths: ["/enterprises", "/challenges", "/sponsor-faq"],
        anyCapability: SPONSOR_LOGISTICS_STAFF_CAPABILITIES,
        sponsorVisible: true,
        subItems: SPONSOR_LOGISTICS_VIEWS.map((view) =>
          sub(view.title, sponsorLogisticsHref(view.tab), view.icon, {
            anyCapability: view.staff,
            sponsorVisible: true,
          }),
        ),
      },
    ],
  },
  {
    id: "judging",
    label: "workspaceJudging",
    items: [
      {
        title: "queueOperations",
        navTitle: "navQueues",
        href: "/queue",
        icon: ListNumbersIcon,
        subItems: [
          sub("rooms", "/queue?tab=rooms", ListNumbersIcon),
          sub("queueTeamQueues", "/queue?tab=queues", ListNumbersIcon),
          sub("roomConfigurationTitle", "/queue?tab=configuration", ListNumbersIcon, {
            capability: CAPABILITIES.QUEUE_ADMIN,
          }),
        ],
        anyCapability: [
          CAPABILITIES.QUEUE_OPERATE,
          CAPABILITIES.QUEUE_ADMIN,
          CAPABILITIES.JUDGE_PANEL,
          CAPABILITIES.SPONSORS_MANAGE,
        ],
        sponsorVisible: true,
      },
      {
        title: "judging",
        navTitle: "navJudging",
        href: "/judging",
        icon: GavelIcon,
        anyCapability: [
          CAPABILITIES.QUEUE_OPERATE,
          CAPABILITIES.QUEUE_ADMIN,
          CAPABILITIES.JUDGE_PANEL,
        ],
        judgeVisible: true,
      },
    ],
  },
  {
    id: "programme",
    label: "workspaceEvent",
    items: [
      {
        title: "schedule",
        href: "/schedule",
        icon: CalendarDotsIcon,
        anyCapability: anyViewCapability(PROGRAMME_VIEWS),
        subItems: viewItems(PROGRAMME_VIEWS, CalendarDotsIcon),
      },
      {
        title: "announcements",
        href: "/announcements",
        icon: MegaphoneIcon,
        capability: CAPABILITIES.ANNOUNCEMENTS_MANAGE,
      },
      {
        title: "campaigns",
        href: "/campaigns",
        icon: BroadcastIcon,
        capability: CAPABILITIES.CAMPAIGNS_READ,
      },
      {
        title: "tvControl",
        navTitle: "navScreens",
        href: "/tv/control",
        icon: TelevisionSimpleIcon,
        capability: CAPABILITIES.TV_CONTROL,
      },
    ],
  },
  {
    id: "control",
    label: "workspaceControl",
    items: [
      {
        title: "contentReports",
        href: "/reports",
        icon: FlagIcon,
        anyCapability: [CAPABILITIES.USERS_WRITE, CAPABILITIES.PROJECTS_EDIT],
      },
      {
        title: "auditLog",
        navTitle: "navAudit",
        href: "/audit",
        icon: LogIcon,
        capability: CAPABILITIES.AUDIT_READ,
      },
      {
        title: "eventSettings",
        navTitle: "navEventSettings",
        href: "/settings/event",
        icon: GearSixIcon,
        subItems: EVENT_SETTINGS_SUBITEMS,
        anyCapability: [
          CAPABILITIES.EVENT_MANAGE,
          CAPABILITIES.VENUE_MANAGE,
          CAPABILITIES.BRAND_MANAGE,
          CAPABILITIES.WALLET_MANAGE,
          CAPABILITIES.PRESENCE_MANAGE,
          CAPABILITIES.INVITES_MANAGE,
          CAPABILITIES.QUEUE_ADMIN,
        ],
      },
      {
        title: "libraries",
        href: "/settings/libraries",
        icon: BooksIcon,
        anyCapability: [CAPABILITIES.INTOLERANCES_MANAGE, CAPABILITIES.HELPDESK_MANAGE],
        subItems: [
          sub("foodIntolerances", "/settings/libraries?tab=intolerances", BooksIcon, {
            capability: CAPABILITIES.INTOLERANCES_MANAGE,
          }),
          sub("shirtSizesGroup", "/settings/libraries?tab=shirt-sizes", BooksIcon, {
            capability: CAPABILITIES.INTOLERANCES_MANAGE,
          }),
          sub("universitiesTab", "/settings/libraries?tab=universities", BooksIcon, {
            capability: CAPABILITIES.INTOLERANCES_MANAGE,
          }),
          sub("degreesTab", "/settings/libraries?tab=degrees", BooksIcon, {
            capability: CAPABILITIES.INTOLERANCES_MANAGE,
          }),
          sub("categoriesTab", "/settings/libraries?tab=categories", BrainIcon, {
            capability: CAPABILITIES.HELPDESK_MANAGE,
          }),
        ],
      },
      {
        title: "translationsTitle",
        href: "/translations",
        icon: TranslateIcon,
        anyCapability: TRANSLATION_CAPABILITIES,
      },
      {
        title: "rolesTitle",
        href: "/permissions",
        icon: ShieldCheckIcon,
        capability: CAPABILITIES.PERMISSIONS_MANAGE,
      },
    ],
  },
];
