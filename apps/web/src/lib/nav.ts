import { CAPABILITIES, type Capability } from "@hackos/shared/capabilities";
import type { Icon as PhosphorIcon } from "@phosphor-icons/react";
import { AddressBookIcon } from "@phosphor-icons/react/dist/ssr/AddressBook";
import { BellIcon } from "@phosphor-icons/react/dist/ssr/Bell";
import { BooksIcon } from "@phosphor-icons/react/dist/ssr/Books";
import { BrainIcon } from "@phosphor-icons/react/dist/ssr/Brain";
import { CalendarDotsIcon } from "@phosphor-icons/react/dist/ssr/CalendarDots";
import { ChartBarIcon } from "@phosphor-icons/react/dist/ssr/ChartBar";
import { ClipboardTextIcon } from "@phosphor-icons/react/dist/ssr/ClipboardText";
import { EnvelopeSimpleIcon } from "@phosphor-icons/react/dist/ssr/EnvelopeSimple";
import { FileTextIcon } from "@phosphor-icons/react/dist/ssr/FileText";
import { FlagIcon } from "@phosphor-icons/react/dist/ssr/Flag";
import { FolderSimpleIcon } from "@phosphor-icons/react/dist/ssr/FolderSimple";
import { GavelIcon } from "@phosphor-icons/react/dist/ssr/Gavel";
import { GearIcon } from "@phosphor-icons/react/dist/ssr/Gear";
import { HandshakeIcon } from "@phosphor-icons/react/dist/ssr/Handshake";
import { HouseIcon } from "@phosphor-icons/react/dist/ssr/House";
import { ListNumbersIcon } from "@phosphor-icons/react/dist/ssr/ListNumbers";
import { LogIcon } from "@phosphor-icons/react/dist/ssr/Log";
import { MapPinIcon } from "@phosphor-icons/react/dist/ssr/MapPin";
import { MegaphoneIcon } from "@phosphor-icons/react/dist/ssr/Megaphone";
import { PackageIcon } from "@phosphor-icons/react/dist/ssr/Package";
import { QuestionIcon } from "@phosphor-icons/react/dist/ssr/Question";
import { SealCheckIcon } from "@phosphor-icons/react/dist/ssr/SealCheck";
import { ShieldCheckIcon } from "@phosphor-icons/react/dist/ssr/ShieldCheck";
import { StorefrontIcon } from "@phosphor-icons/react/dist/ssr/Storefront";
import { TagIcon } from "@phosphor-icons/react/dist/ssr/Tag";
import { TelevisionSimpleIcon } from "@phosphor-icons/react/dist/ssr/TelevisionSimple";
import { UserIcon } from "@phosphor-icons/react/dist/ssr/User";
import { UserCheckIcon } from "@phosphor-icons/react/dist/ssr/UserCheck";
import { UsersIcon } from "@phosphor-icons/react/dist/ssr/Users";
import { WalletIcon } from "@phosphor-icons/react/dist/ssr/Wallet";
import { WarningIcon } from "@phosphor-icons/react/dist/ssr/Warning";
import { SPONSOR_LOGISTICS_VIEWS, sponsorLogisticsHref } from "./sponsor-logistics";

export interface NavItem {
  title: import("./i18n").MessageKey;
  href: string;
  icon: PhosphorIcon;
  activePaths?: readonly string[];
  /** Required capability to see the item (H8/H55). Omit = visible to all. */
  capability?: Capability;
  /** Visible to any of these capabilities. */
  anyCapability?: Capability[];
  /** Visible to linked sponsor representatives (association-based portal, H55). */
  sponsorVisible?: boolean;
  /** Visible to users assigned as judges to at least one room (association-based, H55). */
  judgeVisible?: boolean;
  /** Hidden from accounts without current role-derived event access. */
  hideForPureApplicant?: boolean;
  /** H18: hidden from people without a place while the gallery will not open to them. */
  hideWithoutGallery?: boolean;
  /** Hidden until the caller actually has a project of their own (issue #424). */
  hideIfNoProject?: boolean;
  /**
   * Hidden from a sponsor representative unless they also have one of their
   * own: their company's projects and the gallery are in the Projects
   * workspace, and they attend through their company, not an application (H55).
   */
  hideForSponsorRepWithout?: "project" | "application";
  /** Hidden until the caller actually has a queue entry of their own (issue #424). */
  hideIfNoQueueItems?: boolean;
  /** Dynamic Statistics ACL may expose the workspace without a global capability. */
  statisticsVisible?: boolean;
  /**
   * Views inside the page, opened with `?tab=` (quick search lists them too).
   * Each carries its own gate and shows only when the parent item does.
   */
  subItems?: NavItem[];
  /** For a section or action inside a view: the view it lives in, shown beside the result. */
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
  icon: PhosphorIcon;
  items: NavItem[];
}

/**
 * Workspace containing the route, resolved by longest matching item href so a
 * child route (`/projects/123`) lands in its parent's workspace (issue
 * #297). Personal-area routes belong to no workspace and resolve to null.
 */
export function workspaceForPath(pathname: string): Workspace | null {
  let best: { workspace: Workspace; length: number } | null = null;
  for (const workspace of WORKSPACES) {
    for (const path of workspace.items.flatMap((item) => [
      item.href,
      ...(item.activePaths ?? []),
    ])) {
      if (pathname !== path && !pathname.startsWith(`${path}/`)) continue;
      if (!best || path.length > best.length) best = { workspace, length: path.length };
    }
  }
  return best?.workspace ?? null;
}

const LAST_WORKSPACE_KEY = "hackos-last-workspace";

/** Per-device last-open workspace (audit §3.3: "keep the last workspace ... per device"). */
export function readLastWorkspace(): string | null {
  if (typeof window === "undefined") return null;
  try {
    return window.localStorage.getItem(LAST_WORKSPACE_KEY);
  } catch {
    return null;
  }
}

export function writeLastWorkspace(id: string) {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(LAST_WORKSPACE_KEY, id);
  } catch {
    // Private browsing or storage disabled — expansion just won't persist.
  }
}

export interface NavVisibilityContext {
  can: (capability: Capability) => boolean;
  canAny: (...capabilities: Capability[]) => boolean;
  /** Linked sponsor representative (association-based portal, H55). */
  isSponsorRep: boolean;
  /** Assigned as a judge to at least one room (association-based, H55). */
  isEnterpriseJudge: boolean;
  /** No current role-derived event access — see NavItem.hideForPureApplicant. */
  isPureApplicant: boolean;
  /** Has a project of their own, or is currently eligible to self-create one — see NavItem.hideIfNoProject (issue #424). */
  hasProject: boolean;
  /** Has a queue entry of their own — see NavItem.hideIfNoQueueItems (issue #424). */
  hasQueueItems: boolean;
  /** Has an application of their own — see NavItem.hideForSponsorRepWithout. */
  hasApplications?: boolean;
  /** The project gallery is, or is scheduled to be, open to this account (H17/H18). */
  hasGallery: boolean;
  hasStatisticsPanels?: boolean;
}

/**
 * Pure capability/association predicate (H8/H55), extracted so multi-
 * capability combinations (participant+judge, sponsor+judge, admin
 * wildcard) can be unit tested without rendering the sidebar.
 */
export function isNavItemVisible(item: NavItem, ctx: NavVisibilityContext): boolean {
  if (item.hideForPureApplicant && ctx.isPureApplicant) return false;
  if (item.hideWithoutGallery && ctx.isPureApplicant && !ctx.hasGallery) return false;
  if (item.hideIfNoProject && !ctx.hasProject) return false;
  if (ctx.isSponsorRep && item.hideForSponsorRepWithout === "project" && !ctx.hasProject)
    return false;
  if (ctx.isSponsorRep && item.hideForSponsorRepWithout === "application" && !ctx.hasApplications)
    return false;
  if (item.hideIfNoQueueItems && !ctx.hasQueueItems) return false;
  if (item.sponsorVisible && ctx.isSponsorRep) return true;
  if (item.judgeVisible && ctx.isEnterpriseJudge) return true;
  if (item.statisticsVisible && ctx.hasStatisticsPanels) return true;
  if (item.capability) return ctx.can(item.capability);
  if (item.anyCapability) return ctx.canAny(...item.anyCapability);
  return true;
}

/** A representative of one company opens it directly, under its own name (H73). */
export function ownCompanyNavItem(item: NavItem, ownCompanyId: number | null): NavItem {
  if (item.href !== "/enterprises" || ownCompanyId === null) return item;
  return { ...item, title: "myEnterprise", href: `/enterprises/${ownCompanyId}` };
}

/**
 * H73: that company is the representative's own place, so it sits right after
 * Home in the personal area instead of inside the Sponsors workspace.
 */
export function withOwnCompany(personal: NavItem[], ownCompanyId: number | null): NavItem[] {
  const enterprises = WORKSPACES.flatMap((workspace) => workspace.items).find(
    (item) => item.href === "/enterprises",
  );
  if (ownCompanyId === null || !enterprises) return personal;
  const [home, ...rest] = personal;
  const company = ownCompanyNavItem(enterprises, ownCompanyId);
  return home ? [home, company, ...rest] : [company];
}

/** The workspace entry `withOwnCompany` moved to the personal area. */
export function isOwnCompanyMoved(item: NavItem, ownCompanyId: number | null): boolean {
  return ownCompanyId !== null && item.href === "/enterprises";
}

interface NavGroup {
  id: string;
  label: import("./i18n").MessageKey;
  items: NavItem[];
}

/**
 * Every destination the caller can open, grouped like the sidebar: the
 * personal area, then each workspace with a visible item (quick search, #1182).
 */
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

/**
 * A section, field or action inside a view. `go` is the message key of its
 * visible label, which QuickArrival finds on the page; `click` also activates
 * it. It inherits the view's gate.
 */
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
  sub("datesSettingsTitle", "/settings/event?tab=dates", CalendarDotsIcon, {
    anyCapability: [
      CAPABILITIES.EVENT_MANAGE,
      CAPABILITIES.PRESENCE_MANAGE,
      CAPABILITIES.QUEUE_ADMIN,
    ],
  }),
  sub("projectParticipationTitle", "/settings/event?tab=projects", FolderSimpleIcon, {
    anyCapability: [CAPABILITIES.EVENT_MANAGE, CAPABILITIES.PROJECTS_EDIT],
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
  sub("dangerZone", "/settings/event?tab=danger", WarningIcon, {
    capability: CAPABILITIES.ADMIN_ALL,
  }),
];

interface SubDestination {
  item: NavItem;
  parent: NavItem;
  groupId: string;
}

/**
 * Views inside the visible destinations (`?tab=` sections), for quick search.
 * A view needs its destination and its own gate (#1182).
 */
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

/** A field or block inside a section, shown only to whoever may change it. */
const eventPart =
  (tab: string, capability: Capability) =>
  (title: NavItem["title"]): NavItem => ({
    ...deep(inEventTab(tab), title),
    capability,
    anyCapability: undefined,
  });
const eventDate = (capability: Capability) => eventPart("dates", capability);
const projectRule = eventPart("projects", CAPABILITIES.EVENT_MANAGE);

/** Views inside a section that are also search destinations of their own. */
const EVENT_SETTINGS_VIEWS: NavItem[] = [
  sub("projectFormTitle", "/settings/event?tab=projects&view=form", FileTextIcon, {
    capability: CAPABILITIES.PROJECTS_EDIT,
  }),
  sub("presencePolicyTitle", "/settings/event?tab=certificates&view=presence", UserCheckIcon, {
    capability: CAPABILITIES.PRESENCE_MANAGE,
  }),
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
  ...(["judgingStartsLabel", "judgingEndsLabel"] as const).map(eventDate(CAPABILITIES.QUEUE_ADMIN)),
  eventDate(CAPABILITIES.PRESENCE_MANAGE)("automaticEntryTime"),
  deep(inEventTab("event"), "name"),
  deep(inEventTab("event"), "taglineLabel"),
  deep(inEventTab("event"), "timezoneLabel"),
  deep(inEventTab("venue"), "venueNameLabel"),
  deep(inEventTab("venue"), "venueLatitudeLabel"),
  deep(inEventTab("venue"), "venueLongitudeLabel"),
  deep(inEventTab("venue"), "venueWifiSectionTitle"),
  deep(inEventTab("venue"), "networkNameLabel"),
  projectRule("projectDraftVisibilityLabel"),
  projectRule("projectGalleryAudienceLabel"),
  projectRule("projectGithubRequired"),
  projectRule("projectMaxTeamSize"),
  deep(EVENT_SETTINGS_VIEWS[1], "certaintyWindow"),
  deep(inEventTab("invites"), "invitesSponsorsGroup"),
  deep(inEventTab("invites"), "requireSponsorDietaryLabel"),
  deep(inEventTab("invites"), "requireStaffDietaryLabel"),
  deep(inEventTab("invites"), "requireStaffShirtSizeLabel"),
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

/**
 * Stable personal area (audit §3.1): always available to authenticated
 * accounts, independent of any work capability. Order: Home, Help desk,
 * Projects, Contacts, My applications, then Profile and account.
 */
export const PERSONAL_NAV: NavItem[] = [
  {
    title: "home",
    href: "/event",
    icon: HouseIcon,
    activePaths: ["/timetable", "/inbox", "/challenge"],
  },
  {
    title: "helpDeskTitle",
    href: "/help-desk",
    icon: QuestionIcon,
    anyCapability: [
      CAPABILITIES.HELPDESK_REQUEST,
      CAPABILITIES.HELPDESK_OFFER,
      CAPABILITIES.HELPDESK_COVERAGE,
    ],
  },
  // H19: admitted participants create and manage their own project drafts.
  {
    title: "projects",
    href: "/my-project",
    icon: FolderSimpleIcon,
    activePaths: ["/gallery"],
    hideWithoutGallery: true,
    hideForSponsorRepWithout: "project",
  },
  // Event diary (#935): people saved by scanning their badge and sponsor
  // stands. Like the API, it needs current event access only.
  { title: "diary", href: "/people", icon: AddressBookIcon, hideForPureApplicant: true },
  // Participant-facing: everyone can apply (H12-H15). No capability gate;
  // a sponsor representative attends through their company instead.
  {
    title: "myApplications",
    href: "/my-applications",
    icon: FileTextIcon,
    hideForSponsorRepWithout: "application",
  },
  {
    title: "myProfile",
    href: "/settings/profile",
    icon: UserIcon,
    subItems: PROFILE_SUBITEMS,
  },
];

/**
 * Additive work area (audit §3.2). Each workspace groups pages that belong
 * to one domain instead of listing them as globally weighted sidebar items;
 * a workspace is visible whenever at least one of its items is.
 */
export const WORKSPACES: Workspace[] = [
  {
    id: "applications",
    label: "workspaceApplications",
    icon: ClipboardTextIcon,
    items: [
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
    ],
  },
  {
    id: "projects",
    label: "workspaceProjects",
    icon: FolderSimpleIcon,
    items: [
      {
        // H8/H55: judges + sponsor reps get a scoped projects view (backend
        // scopes GET /api/repos by their challenges); full access via projects:*.
        title: "manageProjects",
        href: "/projects",
        icon: FolderSimpleIcon,
        anyCapability: [CAPABILITIES.PROJECTS_READ, CAPABILITIES.JUDGE_PANEL],
        sponsorVisible: true,
        judgeVisible: true,
      },
    ],
  },
  {
    id: "liveJudging",
    label: "workspaceLiveJudging",
    icon: GavelIcon,
    items: [
      {
        title: "queueOperations",
        href: "/queue",
        icon: ListNumbersIcon,
        subItems: [
          sub("allRoomsOverview", "/queue?tab=rooms", ListNumbersIcon),
          sub("judgingQueues", "/queue?tab=queues", ListNumbersIcon),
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
        href: "/judging",
        icon: GavelIcon,
        anyCapability: [
          CAPABILITIES.QUEUE_OPERATE,
          CAPABILITIES.QUEUE_ADMIN,
          CAPABILITIES.JUDGE_PANEL,
        ],
        judgeVisible: true,
      },
      {
        title: "reviewsOverview",
        href: "/queue/reviews",
        icon: ClipboardTextIcon,
        anyCapability: [CAPABILITIES.QUEUE_ADMIN],
        sponsorVisible: true,
      },
    ],
  },
  {
    id: "logistics",
    label: "workspaceLogistics",
    icon: PackageIcon,
    items: [
      // Each entry shows only for operators who hold its capability (H55);
      // scanning itself lives in the mobile app (H22-H26).
      {
        title: "accreditationAndPresence",
        href: "/logistics/presence",
        icon: SealCheckIcon,
        subItems: [
          sub("logisticsOverview", "/logistics/presence?tab=overview", SealCheckIcon),
          sub("peopleTab", "/logistics/presence?tab=people", SealCheckIcon),
          sub("presenceHoursTab", "/logistics/presence?tab=hours", SealCheckIcon, {
            capability: CAPABILITIES.PRESENCE_SCAN,
          }),
          sub("certificates", "/logistics/presence?tab=certificates", SealCheckIcon, {
            capability: CAPABILITIES.PRESENCE_MANAGE,
          }),
        ],
        anyCapability: [
          CAPABILITIES.ACCREDIT_SCAN,
          CAPABILITIES.PRESENCE_SCAN,
          CAPABILITIES.PRESENCE_MANAGE,
          CAPABILITIES.LOGISTICS_STATS,
        ],
      },
      {
        title: "mealsAndActivities",
        href: "/logistics/activities",
        icon: ClipboardTextIcon,
        anyCapability: [CAPABILITIES.ACTIVITY_SCAN, CAPABILITIES.LOGISTICS_STATS],
      },
      {
        title: "rsvpAndDiets",
        href: "/logistics/rsvps",
        icon: UserCheckIcon,
        anyCapability: [CAPABILITIES.LOGISTICS_STATS, CAPABILITIES.MEAL_PLANS_EXPORT],
      },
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
    id: "programme",
    label: "workspaceProgramme",
    icon: CalendarDotsIcon,
    items: [
      {
        title: "manageSchedule",
        href: "/schedule",
        icon: ListNumbersIcon,
        anyCapability: [CAPABILITIES.SCHEDULE_READ, CAPABILITIES.SCHEDULE_MANAGE],
      },
      {
        title: "announcements",
        href: "/announcements",
        icon: MegaphoneIcon,
        capability: CAPABILITIES.ANNOUNCEMENTS_MANAGE,
      },
      {
        title: "tvControl",
        href: "/tv/control",
        icon: TelevisionSimpleIcon,
        capability: CAPABILITIES.TV_CONTROL,
      },
    ],
  },
  {
    id: "sponsors",
    label: "workspaceSponsors",
    icon: HandshakeIcon,
    items: [
      {
        title: "enterprises",
        href: "/enterprises",
        icon: HandshakeIcon,
        capability: CAPABILITIES.SPONSORS_MANAGE,
        sponsorVisible: true,
      },
      {
        // H55/H71/H72: the same page for a company member and for staff, who
        // see every company. Each view keeps its own gate.
        title: "sponsorLogistics",
        href: "/sponsor-logistics",
        icon: PackageIcon,
        activePaths: ["/challenges"],
        anyCapability: [CAPABILITIES.SPONSORS_MANAGE, CAPABILITIES.QUEUE_ADMIN],
        sponsorVisible: true,
        subItems: SPONSOR_LOGISTICS_VIEWS.map((view) =>
          sub(view.title, sponsorLogisticsHref(view.tab), view.icon, {
            anyCapability: view.staff,
            sponsorVisible: true,
          }),
        ),
      },
      {
        // #935: which companies attendees can collect by scanning, and the
        // company tags (NFC tags or wristbands, QR codes) staff define for
        // them. Staff only (#935).
        title: "companyTags",
        href: "/company-tags",
        icon: StorefrontIcon,
        capability: CAPABILITIES.SPONSORS_MANAGE,
      },
      {
        title: "sponsorFaq",
        href: "/sponsor-faq",
        icon: QuestionIcon,
        capability: CAPABILITIES.SPONSORS_MANAGE,
      },
    ],
  },
  {
    id: "eventSetup",
    label: "workspaceEventSetup",
    icon: GearIcon,
    items: [
      {
        title: "eventSettings",
        href: "/settings/event",
        icon: GearIcon,
        subItems: EVENT_SETTINGS_SUBITEMS,
        anyCapability: [
          CAPABILITIES.EVENT_MANAGE,
          CAPABILITIES.VENUE_MANAGE,
          CAPABILITIES.WALLET_MANAGE,
          CAPABILITIES.PRESENCE_MANAGE,
          CAPABILITIES.INVITES_MANAGE,
          CAPABILITIES.QUEUE_ADMIN,
          CAPABILITIES.PROJECTS_EDIT,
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
    ],
  },
  {
    id: "accessAudit",
    label: "workspaceAccessAudit",
    icon: ShieldCheckIcon,
    items: [
      {
        title: "users",
        href: "/users",
        icon: UsersIcon,
        capability: CAPABILITIES.USERS_READ,
      },
      {
        title: "permissions",
        href: "/permissions",
        icon: ShieldCheckIcon,
        capability: CAPABILITIES.PERMISSIONS_MANAGE,
      },
      {
        title: "contentReports",
        href: "/reports",
        icon: FlagIcon,
        anyCapability: [CAPABILITIES.USERS_WRITE, CAPABILITIES.PROJECTS_EDIT],
      },
      {
        title: "auditLog",
        href: "/audit",
        icon: LogIcon,
        capability: CAPABILITIES.AUDIT_READ,
      },
    ],
  },
];
