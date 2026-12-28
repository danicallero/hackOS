/**
 * Capability catalog (H8): permissions are checked against these concrete
 * capability strings, never against illustrative roles. Roles are ordered and
 * grant capabilities with an ALLOW/DENY/INHERIT tri-state per position;
 * `user_effective_capabilities` resolves the final set (see
 * apps/api/src/lib/capabilities.ts).
 *
 * `*` is the admin wildcard: a role holding it passes every check.
 *
 * Naming: `<domain>:<action>`. Add new capabilities here (single source),
 * never as inline string literals in route code.
 */
export const CAPABILITIES = {
  ADMIN_ALL: "*",

  // H7, H8, H10
  USERS_READ: "users:read",
  USERS_WRITE: "users:write",
  PERMISSIONS_MANAGE: "permissions:manage",
  INVITES_MANAGE: "invites:manage",

  // H11-H15
  APPLICATIONS_MANAGE: "applications:manage",
  APPLICATIONS_REVIEW: "applications:review",
  APPLICATIONS_DECIDE: "applications:decide",
  APPLICATIONS_CONFIRM_OVERRIDE: "applications:confirm-override",
  APPLICATIONS_EDIT_RESPONSE: "applications:edit-response",
  STATISTICS_MANAGE: "statistics:manage",

  // H16-H17, H21
  PROJECTS_READ: "projects:read",
  PROJECTS_EDIT: "projects:edit",

  // H22-H26
  ACCREDIT_SCAN: "accredit:scan",
  PRESENCE_SCAN: "presence:scan",
  ACTIVITY_SCAN: "activity:scan",
  LOGISTICS_STATS: "logistics:stats",
  INTOLERANCES_MANAGE: "intolerances:manage",
  // sponsor meal plans (#933): per-person export carries dietary data, so it
  // is separate from the aggregate counts under LOGISTICS_STATS.
  MEAL_PLANS_EXPORT: "meal-plans:export",
  MEAL_PLANS_MANAGE: "meal-plans:manage",

  // H29-H40
  QUEUE_STATUS: "queue:status",
  QUEUE_OPERATE: "queue:operate",
  QUEUE_ADMIN: "queue:admin",
  JUDGE_PANEL: "judge:panel",
  JUDGING_EXPORT: "judging:export",

  // H43-H46
  SPONSORS_MANAGE: "sponsors:manage",

  // H8, H43-H46: split from SPONSORS_MANAGE so a role can manage challenges without
  // enterprise/invite administration.
  CHALLENGES_MANAGE: "challenges:manage",

  // H45, H47-H50. SCHEDULE_MANAGE implies SCHEDULE_READ.
  SCHEDULE_READ: "schedule:read",
  SCHEDULE_MANAGE: "schedule:manage",
  ANNOUNCEMENTS_MANAGE: "announcements:manage",
  TV_CONTROL: "tv:control",

  // #1420. Exact on purpose: writing does not imply reading.
  CAMPAIGNS_READ: "campaigns:read",
  CAMPAIGNS_WRITE: "campaigns:write",
  CAMPAIGNS_RENDER: "campaigns:render",
  CAMPAIGNS_APPROVE: "campaigns:approve",
  CAMPAIGNS_SEND: "campaigns:send",
  CAMPAIGNS_PAST_EDITIONS: "campaigns:past-editions",

  // One capability per event settings tab, so access follows the actual job (H45,
  // H47, H19, H24, H42).
  EVENT_MANAGE: "event:manage",
  VENUE_MANAGE: "venue:manage",
  WALLET_MANAGE: "wallet:manage",
  BRAND_MANAGE: "brand:manage",
  PRESENCE_MANAGE: "presence:manage",

  // H61-H67
  HELPDESK_OFFER: "helpdesk:offer",
  HELPDESK_REQUEST: "helpdesk:request",
  HELPDESK_COVERAGE: "helpdesk:coverage",
  HELPDESK_MANAGE: "helpdesk:manage",

  // H50-H54
  NOTIFICATIONS_SEND: "notifications:send",
  AUDIT_READ: "audit:read",
  EXPORTS_RUN: "exports:run",
} as const;

export type Capability = (typeof CAPABILITIES)[keyof typeof CAPABILITIES];

export const ALL_CAPABILITIES: Capability[] = Object.values(CAPABILITIES);

/**
 * Short, factual, English-only description of what each capability grants
 * (H8). This is the raw catalog — no i18n machinery lives in
 * `packages/shared`, so UI surfaces that show these to a user translate them
 * via their own locale files (e.g. `apps/web/src/app/(app)/permissions/helpers.ts`
 * maps each capability to a `capabilityDescription*` message key) rather than
 * rendering this English text directly. Keep entries terse — what the
 * capability lets someone do, not a sentence with filler.
 */
export const CAPABILITY_DESCRIPTIONS: Record<Capability, string> = {
  "*": "Grants every capability, unconditionally",
  "users:read": "Read any user's profile",
  "users:write": "Edit any user's profile",
  "permissions:manage": "Manage roles and capability assignments",
  "invites:manage": "Manage invite links and pre-assigned roles",
  "applications:manage": "Define application forms and open/close applications",
  "applications:review": "Read and score submitted applications",
  "applications:decide": "Accept or reject applications and send decisions",
  "applications:confirm-override": "Override a participant's confirm/decline as an admin",
  "applications:edit-response": "Edit any applicant's form responses",
  "statistics:manage": "Configure who can view each statistics panel",
  "projects:read": "Read native projects",
  "projects:edit": "Edit native projects",
  "accredit:scan": "Check participants in and assign or rotate badges",
  "presence:scan": "Scan door entry and exit",
  "activity:scan": "Scan meals and registrable activities",
  "logistics:stats": "View attendance and logistics statistics panels",
  "intolerances:manage": "Maintain the food-intolerance dictionary",
  "meal-plans:export": "Export per-person RSVP with dietary data",
  "meal-plans:manage": "Edit anyone's RSVP",
  "queue:status": "View your own judging queue and status",
  "queue:operate": "Call, skip, mark no-show, pause, or requeue teams",
  "queue:admin": "Manage rooms, assignments, settings, and disqualifications",
  "judge:panel": "Bring in, start, and evaluate judging sessions",
  "judging:export": "Export judging scores and results",
  "sponsors:manage": "Manage companies and sponsor invites",
  "challenges:manage": "Create, edit, and publish sponsor challenges",
  "schedule:read":
    "View the full event schedule, including hidden and unpublished entries and staff fields",
  "schedule:manage": "Manage the event schedule",
  "announcements:manage": "Create and send announcements",
  "tv:control": "Control what displays on TV screens",
  "campaigns:read": "View communication campaigns",
  "campaigns:write": "Create, edit and archive communication campaigns",
  "campaigns:render": "Generate the images and videos of campaign pieces",
  "campaigns:approve": "Approve what a campaign sends or publishes",
  "campaigns:send": "Send campaign emails, publish on social networks, and stop a send",
  "campaigns:past-editions": "Email people from past editions in a campaign",
  "event:manage": "Edit event identity and timing windows",
  "venue:manage": "Edit venue location and Wi-Fi credentials",
  "wallet:manage": "Edit Apple Wallet pass fields and labels",
  "brand:manage": "Change the logos and drawings that campaign pieces use",
  "presence:manage": "Configure automatic-presence policy",
  "helpdesk:offer": "Publish a helper profile and claim help requests",
  "helpdesk:request": "Browse helpers and request help",
  "helpdesk:coverage": "View help desk coverage across the event",
  "helpdesk:manage": "Rename and merge help desk categories",
  "notifications:send": "Send notifications to users",
  "audit:read": "Read the audit log",
  "exports:run": "Run data exports",
};

/**
 * Read/write classification for closed editions (docs/multi-edition-plan.md
 * §3, H8). A closed edition is read-only: people keep the screens of the role
 * they had, so every capability that gates something to *look at* stays
 * (`read`), while capabilities that only perform operational actions (scan,
 * send, invite, override) are dropped (`write`). Mutations are blocked
 * separately by the edition write guard, so a `read` capability that also
 * covers edits still cannot change a closed edition. Exhaustive on purpose: a
 * new capability must be classified here.
 */
export const CAPABILITY_ACCESS: Record<Capability, "read" | "write"> = {
  "*": "write",
  "users:read": "read",
  "users:write": "read",
  "permissions:manage": "read",
  "invites:manage": "write",
  "applications:manage": "read",
  "applications:review": "read",
  "applications:decide": "read",
  "applications:confirm-override": "write",
  "applications:edit-response": "write",
  "statistics:manage": "read",
  "projects:read": "read",
  "projects:edit": "read",
  "accredit:scan": "write",
  "presence:scan": "write",
  "activity:scan": "write",
  "logistics:stats": "read",
  "intolerances:manage": "write",
  "meal-plans:export": "read",
  "meal-plans:manage": "write",
  "queue:status": "read",
  "queue:operate": "read",
  "queue:admin": "read",
  "judge:panel": "read",
  "judging:export": "read",
  "sponsors:manage": "read",
  "challenges:manage": "write",
  "schedule:read": "read",
  "schedule:manage": "read",
  "announcements:manage": "read",
  "tv:control": "write",
  "campaigns:read": "read",
  "campaigns:write": "write",
  "campaigns:render": "write",
  "campaigns:approve": "write",
  "campaigns:send": "write",
  "campaigns:past-editions": "write",
  "event:manage": "read",
  "venue:manage": "read",
  "wallet:manage": "read",
  "brand:manage": "read",
  "presence:manage": "read",
  "helpdesk:offer": "read",
  "helpdesk:request": "read",
  "helpdesk:coverage": "read",
  "helpdesk:manage": "write",
  "notifications:send": "write",
  "audit:read": "read",
  "exports:run": "read",
};

/** What a role keeps in a closed edition; `*` expands to every read capability. */
export function closedEditionCapabilities(granted: Iterable<string>): Set<string> {
  const held = new Set(granted);
  const wildcard = held.has(CAPABILITIES.ADMIN_ALL);
  return new Set(
    ALL_CAPABILITIES.filter(
      (capability) =>
        CAPABILITY_ACCESS[capability] === "read" && (wildcard || held.has(capability)),
    ),
  );
}
