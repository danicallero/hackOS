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
  /** H8: null if they hold no visible role. */
  visibleRoleName: string | null;
  capabilities: Capability[];
  edition?: { eventKey: string; name: string; status: EditionStatus; isCurrent: boolean };
  /** H8: highest position first. */
  roles: AssignedRoleSummary[];
  /** H55: a sponsor rep who also judges needs both workspaces. */
  isEnterpriseJudge: boolean;
  isSponsorRep: boolean;
  soleSponsorEnterpriseId: number | null;
  /** Participant confirmation wins over mentor, sponsor and staff. */
  attendanceKind?: "participant" | "mentor" | "sponsor" | "staff" | null;
  /** Role-derived; gates ticket, wallet and participant-only nav. */
  hasEventAccess: boolean;
  /** #424 */
  hasProject: boolean;
  /** #424 */
  hasQueueItems: boolean;
  /** H19: keeps My project visible before there is a project. */
  canCreateProject: boolean;
  /** H7: set once an application is accepted. */
  profileLocked: boolean;
  /** H7: dietary data stays editable after acceptance only until a first answer exists. */
  dietaryLocked: boolean;
  hasStatisticsPanels: boolean;
  /** H45/H47: every shown and typed time is in this zone, not the browser's. */
  eventTimezone: string;
  /** #933: an empty answer counts. */
  dietaryConfirmedAt: string | null;
  /** #933: in display order. */
  pendingProfileTasks: ("dietary" | "meal_plan")[];
  /** H51 */
  notificationOnboardingRequired: boolean;
}

export type { I18nText, Language };

export interface UserListItem {
  id: number;
  email: string;
  emailVerified: boolean;
  name: string | null;
  surname: string | null;
  /** Authenticated route (#934). */
  image: string | null;
  badgeId: string | null;
  /** H8 */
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

// H8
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

/** H8, H22, H25 */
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

/** H8 */
export interface RoleSummary {
  id: number;
  name: string;
  /** Higher sorts first. */
  position: number;
  /** May be shown as a user's public role. */
  isVisible: boolean;
  /** Grants event-app and entrance-ticket access. */
  eventAccess: boolean;
  /** Informational only; does not by itself lock the role. */
  isProtected: boolean;
  /** H8: seeded roles can be trashed, restored and reset to default. */
  isSeeded: boolean;
  /** A capability with no row is 'inherit'. */
  capabilities: { capability: string; state: PermissionState }[];
  memberIds: number[];
  /** H8: a deleted role grants nothing. */
  deletedAt: string | null;
}
export type RoleDetail = RoleSummary;

export interface RoleSeedDiff {
  isSeeded: boolean;
  hasDrifted: boolean;
  diff: { capability: string; current: PermissionState; default: PermissionState }[];
  eventAccess: { current: boolean; default: boolean } | null;
}

// H8
export interface RoleGrantRule {
  id: number;
  roleId: number;
  roleName: string;
  /** Null when the rule fires off sourceRoleId; the two are exclusive. */
  triggerEvent: string | null;
  /** Set means the rule fires when this role is assigned or removed (H8). */
  sourceRoleId: number | null;
  sourceRoleName: string | null;
  action: "grant" | "revoke";
  enabled: boolean;
  /** Null applies to every enterprise. */
  enterpriseId: number | null;
  enterpriseName: string | null;
}

/** Keys select web i18n entries. */
export interface RoleTemplate {
  key: string;
  labelKey: MessageKey;
  descriptionKey: MessageKey;
  capabilities: Capability[];
}

export interface Intolerance {
  id: number;
  label: I18nText;
  description: I18nText | null;
}

export interface PassBackField {
  label: string;
  value: string;
}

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
  /** Doors open, shown on the Wallet pass; not the hacking start. */
  eventStartsAt: string | null;
  /** Wallet pass expiry; not the hacking end. */
  eventEndsAt: string | null;
  hackingStartsAt: string | null;
  hackingEndsAt: string | null;
  showStartCountdown: boolean;
  /** H17 */
  projectDraftsOpenAt: string | null;
  projectSubmissionsCloseAt: string | null;
  projectDraftVisibility: "team_only" | "attendees" | "public";
  projectGalleryOpensAt: string | null;
  projectGalleryAudience: "staff" | "attendees" | "public";
  projectMaxTeamSize: number | null;
  projectGithubRequired: boolean;
  /** Entry instant applied to people accredited earlier. */
  presenceAutoEntryAt: string | null;
  /** Without an exit or activity signal for longer, provisional time is invalidated. */
  presenceCertaintyWindowMinutes: number;
  judgingStartsAt: string | null;
  judgingEndsAt: string | null;
  venueName: string | null;
  venueLatitude: number | null;
  venueLongitude: number | null;
  /** H42: absent from /api/public/event. */
  wifiSsid: string | null;
  wifiPassword: string | null;
  passFrontFields: PassBackField[];
  passBackFields: PassBackField[];
  passFieldLabels: PassFieldLabels;
  passFieldVisibility: PassFieldVisibility;
  /** Fills the pass's "Organized by" back field. */
  organizerName: string;
  /** H10 */
  requireSponsorShirtSize: boolean;
  requireSponsorDietary: boolean;
  requireStaffShirtSize: boolean;
  requireStaffDietary: boolean;
  /** H12 */
  shirtSizes: string[];
}

export type InviteKind = "staff" | "sponsor" | "participant";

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

export interface InviteLookup {
  email: string | null;
  kind: InviteKind;
  enterpriseName: string | null;
  reusable: boolean;
  maxRedeems: number | null;
  redeemedCount: number;
  remainingRedeems: number | null;
  expired: boolean;
  /** H43 */
  representativeLimitReached: boolean;
  roleNames: string[];
  /** H10 */
  requireShirtSize: boolean;
  requireDietary: boolean;
}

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

// H10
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

export interface EnterpriseSummary {
  id: number;
  name: string;
}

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
  /** H19: overrides `hackingStartsAt` for project creation. */
  projectDraftsOpenAt?: string | null;
  /** H17: overrides `hackingEndsAt` for project submissions. */
  projectSubmissionsCloseAt?: string | null;
  projectGalleryOpensAt?: string | null;
  projectGalleryAudience?: "staff" | "attendees" | "public";
  /** H12 */
  shirtSizes?: string[];
}
