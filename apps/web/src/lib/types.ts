import type { Capability } from "@hackos/shared/capabilities";
import type { EditionStatus } from "@hackos/shared/editions";
import type { Language } from "@hackos/shared/locale";
import type { I18nText } from "@hackos/shared/questions";
import type { PassFieldLabels, PassFieldVisibility } from "@hackos/shared/wallet-pass-labels";
import type { MessageKey } from "./message-key";

export interface Me {
  id: number;
  email: string;
  emailVerified: boolean;
  name: string | null;
  surname: string | null;
  image: string | null;
  dni: string | null;
  badgeId: string | null;
  language: string;
  foodIntolerances: number[];
  foodIntoleranceNotes: string | null;
  shirtSize: string | null;
  notes: string | null;
  accountState: "active" | "removal_pending";
  isTestAccount: boolean;
  removal:
    | {
        status: "pending_exit";
        action: "anonymize";
        expiresAt: string;
        canCancel: true;
      }
    | {
        status: "processing";
        action: "delete" | "anonymize";
        expiresAt: string | null;
        canCancel: false;
      }
    | null;
  createdAt: string;
  /** H8: the caller's actual highest-visible role name (null if they hold no visible role). */
  visibleRoleName: string | null;
  capabilities: Capability[];
  /** The edition these facts are scoped to (the viewed one). */
  edition?: { eventKey: string; name: string; status: EditionStatus; isCurrent: boolean };
  /** H8: the caller's complete assigned-role set, highest position first — additive next to `visibleRoleName`. */
  roles: AssignedRoleSummary[];
  /** Association facts underlying `visibleRoleName` (H55) — a sponsor rep who also judges needs both workspaces. */
  isEnterpriseJudge: boolean;
  isSponsorRep: boolean;
  soleSponsorEnterpriseId: number | null;
  /** How the person attends the viewed edition; participant confirmation wins over mentor, sponsor and staff. */
  attendanceKind?: "participant" | "mentor" | "sponsor" | "staff" | null;
  /** Current role-derived event entitlement — drives ticket/wallet exposure and participant-only nav. */
  hasEventAccess: boolean;
  /** Has a project of their own — drives My project nav visibility (issue #424). */
  hasProject: boolean;
  /** Has at least one active queue entry — drives My queue nav visibility (issue #424). */
  hasQueueItems: boolean;
  /** H19 self-creation is currently open to this caller — keeps My project visible without a project yet. */
  canCreateProject: boolean;
  /** H7: once an application is accepted, name/shirt-size/dietary fields are no longer self-editable. */
  profileLocked: boolean;
  /** H7: dietary data stays editable after acceptance only until a first answer exists. */
  dietaryLocked: boolean;
  hasStatisticsPanels: boolean;
  /** H45/H47: the event's IANA timezone; every shown and typed time is this wall clock, not the browser's. */
  eventTimezone: string;
  /** #933: when the person last saved an explicit dietary answer (an empty one counts). */
  dietaryConfirmedAt: string | null;
  /** #933: next-entry prompt steps, in display order. */
  pendingProfileTasks: ("dietary" | "meal_plan")[];
  /** H51: first-run prompt to choose notification channels (people with event access). */
  notificationOnboardingRequired: boolean;
}

export type { I18nText, Language };

export interface UserListItem {
  id: number;
  email: string;
  emailVerified: boolean;
  name: string | null;
  surname: string | null;
  /** Authenticated account-photo route (#934), or null without a photo. */
  image: string | null;
  badgeId: string | null;
  /** H8: this user's actual highest-visible role name (null if they hold no visible role). */
  visibleRoleName: string | null;
  language: string;
  shirtSize: string | null;
  foodIntolerances: number[];
  foodIntoleranceNotes: string | null;
  applicationStatus: string | null;
  confirmedSpot: boolean;
  isTestAccount: boolean;
  createdAt: string;
}
export interface UserList {
  users: UserListItem[];
  total: number;
}

/** H8: an entry in a user's full assigned-role list (see `Me.roles`/`UserDetail.roles`). */
interface AssignedRoleSummary {
  id: number;
  name: string;
  position: number;
  isVisible: boolean;
  eventAccess: boolean;
}

export interface UserDetail extends Omit<Me, "visibleRoleName" | "capabilities" | "roles"> {
  visibleRoleName: string | null;
  capabilities: Capability[];
  roles: AssignedRoleSummary[];
}

/** GET /api/users/:id/card: the person as a scanning desk reads them (H8, H22, H25). */
export interface UserCard {
  id: number;
  name: string | null;
  surname: string | null;
  image: string | null;
  badgeId: string | null;
  visibleRoleName: string | null;
  confirmedSpot: boolean;
}

export type PermissionState = "allow" | "deny" | "inherit";

/** GET /api/roles item (H8: the hierarchical, position-ordered multi-role model). */
export interface RoleSummary {
  id: number;
  name: string;
  /** One global hierarchy — higher sorts first. */
  position: number;
  /** Whether this can be shown as a user's public role. */
  isVisible: boolean;
  /** Whether holding this role grants event-app and entrance-ticket access. */
  eventAccess: boolean;
  /** Built-in roles (e.g. Platform administrator). Informational only — see deletedAt/name for what's actually locked. */
  isProtected: boolean;
  /** H8: true for a role from the seeded default catalog. Scopes trash/restore and gates reset-to-default. */
  isSeeded: boolean;
  /** Sparse: a capability with no explicit row is implicitly 'inherit'. */
  capabilities: { capability: string; state: PermissionState }[];
  memberIds: number[];
  /** H8: soft-delete marker. Non-null means this role grants nothing and is hidden from the default list. */
  deletedAt: string | null;
}
/** GET /api/roles/:id — identical shape to the list item. */
export type RoleDetail = RoleSummary;

/** GET /api/roles/:id/seed-diff — a seeded role's drift from its seed-time snapshot. */
export interface RoleSeedDiff {
  isSeeded: boolean;
  hasDrifted: boolean;
  diff: { capability: string; current: PermissionState; default: PermissionState }[];
  eventAccess: { current: boolean; default: boolean } | null;
}

/** GET/POST/PATCH /api/role-grant-rules item (H8: admin-configurable automatic role grant/revoke rules). */
export interface RoleGrantRule {
  id: number;
  roleId: number;
  roleName: string;
  /** Mutually exclusive with sourceRoleId — null when this rule fires off sourceRoleId instead. */
  triggerEvent: string | null;
  /** Mutually exclusive with triggerEvent — set means "fires when this role is assigned/removed" (H8 role-assignment-as-trigger). */
  sourceRoleId: number | null;
  sourceRoleName: string | null;
  action: "grant" | "revoke";
  enabled: boolean;
  /** null = applies to every occurrence of triggerEvent, not just one enterprise. */
  enterpriseId: number | null;
  enterpriseName: string | null;
}

/** GET /api/role-templates item. Keys select the web i18n catalog. */
export interface RoleTemplate {
  key: string;
  labelKey: MessageKey;
  descriptionKey: MessageKey;
  capabilities: Capability[];
}

/** Food-intolerance dictionary entry (GET /api/public/food-intolerances). */
export interface Intolerance {
  id: number;
  label: I18nText;
  description: I18nText | null;
}

export interface PassBackField {
  label: string;
  value: string;
}

/** GET/PUT /api/event. */
/** Every event date, read and saved as one resource (`/api/event/dates`). */
export type EventDatesConfig = Pick<
  EventConfig,
  | "name"
  | "timezone"
  | "showStartCountdown"
  | "eventStartsAt"
  | "eventEndsAt"
  | "presenceAutoEntryAt"
  | "hackingStartsAt"
  | "hackingEndsAt"
  | "projectDraftsOpenAt"
  | "projectSubmissionsCloseAt"
  | "projectGalleryOpensAt"
  | "judgingStartsAt"
  | "judgingEndsAt"
> & {
  eventReminder: NonNullable<EventConfig["eventReminder"]> | null;
  /** Empty without access to application forms (H11). */
  applications: { id: number; name: string; openAt: string | null; closeAt: string | null }[];
};

export interface EventConfig {
  eventReminder?: {
    id: number;
    scheduled_at: string;
    status: "scheduled" | "queued" | "cancelled" | "expired";
    recipient_count: number;
  } | null;
  name: string | null;
  tagline: string | null;
  timezone: string;
  /** Doors open — the time shown on the Apple Wallet pass. Not the hacking start. */
  eventStartsAt: string | null;
  /** Event over — the Wallet pass expires then. Not the hacking end. */
  eventEndsAt: string | null;
  hackingStartsAt: string | null;
  hackingEndsAt: string | null;
  showStartCountdown: boolean;
  /** H17: event-time project phases, saved with the event category. */
  projectDraftsOpenAt: string | null;
  projectSubmissionsCloseAt: string | null;
  projectDraftVisibility: "team_only" | "attendees" | "public";
  projectGalleryOpensAt: string | null;
  projectGalleryAudience: "staff" | "attendees" | "public";
  projectMaxTeamSize: number | null;
  projectGithubRequired: boolean;
  /** Optional common entry instant used for people accredited earlier. */
  presenceAutoEntryAt: string | null;
  /** Maximum time without an exit or activity signal before provisional time is invalidated. */
  presenceCertaintyWindowMinutes: number;
  judgingStartsAt: string | null;
  judgingEndsAt: string | null;
  venueName: string | null;
  venueLatitude: number | null;
  venueLongitude: number | null;
  /**
   * Venue Wi-Fi shown on the TV screens (H42). Absent from /api/public/event —
   * only the settings page and the TV feed (/api/tv/config) serve it.
   */
  wifiSsid: string | null;
  wifiPassword: string | null;
  passFrontFields: PassBackField[];
  passBackFields: PassBackField[];
  passFieldLabels: PassFieldLabels;
  passFieldVisibility: PassFieldVisibility;
  /** Read-only: what the pass's "Organized by" back field is filled with. */
  organizerName: string;
  /** H10: whether an invited sponsor/staff account must supply a shirt size / sees dietary fields when claiming. */
  requireSponsorShirtSize: boolean;
  requireSponsorDietary: boolean;
  requireStaffShirtSize: boolean;
  requireStaffDietary: boolean;
  /** H12: the options every shirt-size picker in the app renders. */
  shirtSizes: string[];
}

export type InviteKind = "staff" | "sponsor" | "participant";

/** POST /api/invites response. */
export interface Invite {
  id: number;
  email: string;
  kind: InviteKind;
  enterpriseId: number | null;
  roleIds: number[];
  expiresAt: string;
  usedAt: string | null;
  token: string | null;
}

/** GET /api/invites/lookup — what the invitee sees before accepting. */
export interface InviteLookup {
  email: string | null;
  kind: InviteKind;
  enterpriseName: string | null;
  reusable: boolean;
  maxRedeems: number | null;
  redeemedCount: number;
  remainingRedeems: number | null;
  expired: boolean;
  /** H43: a representative's link while the company is at its representative limit. */
  representativeLimitReached: boolean;
  roleNames: string[];
  /** Whether this claim must supply a shirt size / should show dietary fields (H10). */
  requireShirtSize: boolean;
  requireDietary: boolean;
}

/** GET/POST /api/invites/enterprise-links. */
export interface EnterpriseInviteLink {
  id: number;
  enterpriseId: number;
  enterpriseName: string;
  token: string;
  url: string;
  maxRedeems: number | null;
  redeemedCount: number;
  remainingRedeems: number | null;
  expiresAt: string | null;
  revokedAt: string | null;
  createdAt: string;
  createdByName: string | null;
  status: "active" | "expired" | "exhausted" | "withdrawn";
  redemptions: Array<{
    id: number;
    userId: number | null;
    email: string;
    name: string | null;
    redeemedAt: string;
    redeemedIp: string | null;
    redeemedUserAgent: string | null;
  }>;
}

/** GET/POST /api/invites/user-links — reusable account-creation links (H10). */
export interface UserInviteLink {
  id: number;
  kind: InviteKind;
  enterpriseId: number | null;
  enterpriseName: string | null;
  applicationId: number | null;
  applicationName: string | null;
  roleIds: number[];
  token: string;
  url: string;
  maxRedeems: number | null;
  redeemedCount: number;
  remainingRedeems: number | null;
  expiresAt: string | null;
  revokedAt: string | null;
  createdAt: string;
  createdByName: string | null;
  status: "active" | "expired" | "exhausted" | "withdrawn";
  redemptions: Array<{
    id: number;
    userId: number | null;
    email: string;
    name: string | null;
    redeemedAt: string;
    redeemedIp: string | null;
    redeemedUserAgent: string | null;
  }>;
}

/** Minimal enterprise shape for the sponsor-invite picker (GET /api/enterprises). */
export interface EnterpriseSummary {
  id: number;
  name: string;
}

/** GET /api/public/event: the event's public timing and display flags. */
export interface PublicEvent {
  name: string | null;
  tagline: string | null;
  timezone: string;
  eventStartsAt?: string | null;
  eventEndsAt?: string | null;
  hackingStartsAt: string | null;
  hackingEndsAt: string | null;
  showStartCountdown: boolean;
  judgingStartsAt: string | null;
  judgingEndsAt: string | null;
  /** H19: when set, overrides `hackingStartsAt` as the start of project creation. */
  projectDraftsOpenAt?: string | null;
  /** H17: when set, overrides `hackingEndsAt` as the end of project submissions. */
  projectSubmissionsCloseAt?: string | null;
  projectGalleryOpensAt?: string | null;
  projectGalleryAudience?: "staff" | "attendees" | "public";
  /** H12: the options every shirt-size picker in the app renders. */
  shirtSizes?: string[];
}
