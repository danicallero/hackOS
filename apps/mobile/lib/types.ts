import type { EditionStatus } from "@hackos/shared/editions";
/** Subset of GET /api/me's response (apps/api/src/modules/identity/routes/profile.ts) this app reads. */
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
  /**
   * The user's actual highest-visible role name, or null when none (H8 —
   * badge_category retired). This preserves the canonical GET /api/me field
   * name rather than creating a mobile-only identity alias.
   */
  visibleRoleName: string | null;
  /** True when the account has at least one assigned role with event_access. */
  hasEventAccess: boolean;
  /** H45/H47: the event's IANA timezone; every shown and typed time is this clock, not the phone's. */
  eventTimezone: string;
  hasQueueItems: boolean;
  capabilities: string[];
  // Optional: an offline profile cached by an older build lacks these (#933).
  /** #933: last explicit dietary answer, including "no restrictions". */
  dietaryConfirmedAt?: string | null;
  /** H7: dietary fields are no longer self-editable after an accepted application. */
  profileLocked?: boolean;
  /** H7: dietary data stays editable after acceptance only until a first answer exists. */
  dietaryLocked?: boolean;
  isSponsorRep?: boolean;
  /** How the person attends the viewed edition; participant confirmation wins over mentor, sponsor and staff. */
  attendanceKind?: "participant" | "mentor" | "sponsor" | "staff" | null;
  /** #933: profile data to ask for on next entry. */
  pendingProfileTasks?: ProfileTask[];
  pendingRsvps?: boolean;
  /** H51: first-run prompt to choose notification channels (people with event access). */
  notificationOnboardingRequired?: boolean;
  /** The edition this profile was read in (multi-edition); absent on older servers. */
  edition?: { eventKey: string; name: string; status: EditionStatus; isCurrent: boolean };
}

export type ProfileTask = "dietary" | "meal_plan" | "rsvp";

/** Anonymous event details shown before sign-in. */
export interface PublicEvent {
  name: string | null;
  tagline: string | null;
}
