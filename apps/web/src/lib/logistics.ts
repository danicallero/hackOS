import { api } from "@/lib/api";
import type { I18nText, Translate } from "@/lib/i18n";
import type { RsvpKind } from "@/lib/rsvp";
import type { Language } from "@/lib/types";

export interface PersonCard {
  userId: number;
  name: string | null;
  surname: string | null;
  intolerances: { id: number; label: Record<string, string> | unknown }[];
  foodIntoleranceNotes: string | null;
  notes: string | null;
}

export interface AccreditationLookup extends PersonCard {
  email: string | null;
  dni: string | null;
  shirtSize: string | null;
  confirmed: boolean;
  hasEventAccess: boolean;
  hasTicket: boolean;
  alreadyAccredited: boolean;
  currentBadge: string | null;
}

export interface AccreditationRoleCount {
  /** H8: null without a visible role. */
  role: string | null;
  count: number;
}

export interface PersonDirectoryEntry {
  userId: number;
  photoUrl: string | null;
  name: string | null;
  surname: string | null;
  email: string | null;
  badgeId: string | null;
  dni: string | null;
  role: string | null;
  eventAccess: boolean;
  confirmed: boolean;
  present: boolean;
}

export interface PresenceEstimate {
  at: string;
  presentCount: number;
  present: number[];
}

export interface PresenceLookup extends Omit<PersonCard, "userId"> {
  /** Omitted for a removal-pending account to avoid retaining its identity after exit. */
  userId?: number;
  badgeId: string;
  /** Removal-pending accounts are exit-only. */
  pendingExit?: true;
  present: boolean;
  /** An 'in' scan is rejected while this is set. */
  openSince: string | null;
}

interface PresenceScanResult {
  logged: true;
  timeLogId: number;
  userId: number;
  kind: "in" | "out";
  scannedAt: string;
  manual: boolean;
}

interface PresenceInterval {
  start: string;
  end: string;
  /** False when `end` is inferred from a gap or the session is open. */
  confirmed: boolean;
}

export interface PresenceHours {
  userId: number;
  name?: string | null;
  surname?: string | null;
  hours: number;
  intervals?: PresenceInterval[];
}

export interface TimeLogEntry {
  id: number;
  kind: "in" | "out";
  scannedAt: string;
  notes: string | null;
  // null: system-generated event-end exit (H24).
  scannedBy: { userId: number; name: string | null; surname: string | null } | null;
}

export interface PresenceTimelineSignal {
  id: number;
  source: "door" | "activity" | "help";
  kind: "in" | "out" | "activity" | "help";
  occurredAt: string;
  activityId: number | null;
  activityName: string | null;
  category: string | null;
  notes: string | null;
  // null: system-generated event-end exit (H24).
  recordedBy: { userId: number; name: string | null; surname: string | null } | null;
}

export interface PresenceCertaintyWindow {
  start: string;
  deadline: string;
  securedUntil: string | null;
  status: "secured" | "provisional" | "invalid";
  openedBy: "in" | "activity";
  closedBy: "in" | "out" | "activity" | null;
  /** H24: illegal in→in sequence. */
  conflict: boolean;
}

/** H24: the repair goes inside (from, to). */
export interface PresenceConflict {
  firstLogId: number;
  secondLogId: number;
  from: string;
  to: string;
}

/** H24. */
export interface PresenceRepair extends PresenceConflict {
  userId: number;
  name: string | null;
  surname: string | null;
}

/** H22-H24. */
export function personAttendanceHref(userId: number): string {
  return `/users/${userId}?tab=attendance`;
}

/** #1083. */
export function personCertificatesHref(userId: number): string {
  return `/users/${userId}?tab=certificates`;
}

export interface PresenceTimelineData {
  person: { name: string | null; surname: string | null };
  certaintyWindowMinutes: number;
  activities: Array<{ id: number; name: string; category: string }>;
  signals: PresenceTimelineSignal[];
  conflicts: PresenceConflict[];
  windows: PresenceCertaintyWindow[];
}

interface TimeLogUpdateResult {
  id: number;
  userId: number;
  kind: "in" | "out";
  scannedAt: string;
  notes: string | null;
}

export interface OpenPresenceSession {
  /** Identity-free, unique per session row. */
  sessionId: number;
  /** Omitted for a removal-pending account. */
  userId?: number;
  name: string | null;
  surname: string | null;
  since: string;
  lastSignal: string;
  /** Removal-pending accounts are exit-only. */
  pendingExit?: true;
  /** No signal for longer than the suspicious-gap window: flagged, not auto-closed. */
  stale: boolean;
}

export interface StaffScanRankingRow {
  staffId: number;
  name: string;
  surname: string;
  accreditationCount: number;
  presenceCount: number;
  activityCount: number;
  total: number;
}

export interface HourlyBucket {
  bucket: string;
  n: number;
}

/** #933. */
export interface MealPlanSummary {
  activityId: number;
  name: string;
  nameI18n: Record<string, string>;
  startsAt: string;
  attending: number;
  notAttending: number;
  unanswered: number;
  intolerances: Array<{ id: number; label: I18nText; n: number }>;
  withNotes: number;
}

export interface LogisticsStats {
  accreditedCount: number;
  currentlyPresent: number;
  accreditedByRole: Array<{
    role: string | null;
    count: number;
  }>;
  /** H27: a role can appear twice. */
  attendanceByRole: Array<{
    role: string;
    eligible: number;
    accredited: number;
    inside: number;
  }>;
  projects: {
    total: number;
    challenges: Array<{
      challengeId: number;
      title: string;
      titleI18n: Record<string, string> | null;
      projects: number;
    }>;
  };
  hourly: {
    accreditations: HourlyBucket[];
    meals: HourlyBucket[];
    activities: HourlyBucket[];
  };
  meals: Array<{
    activityId: number;
    name: string;
    served: number;
    distinctPeople: number;
    repeats: number;
    presentAttendees: number;
  }>;
  activities: Array<{
    activityId: number;
    name: string;
    category: string;
    scans: number;
    attendees: number;
    repeats: number;
    presentAttendees: number;
  }>;
}

export interface ScannableActivity {
  activityId: number;
  name: string;
  category: string;
  count: number;
  distinctPeople: number;
  /** Repeat servings or re-scans. */
  repeats: number;
}

/** H25-H27: people counted once across activities. */
export interface ScannableSummary {
  people: number;
  activityPeople: number;
  accredited: number;
  accreditedPeople: number;
}

export type { ScheduleAudience };
/** Either `userId` or `freeTextName`, never both. */
export interface ScheduleOwner {
  id: number;
  userId: number | null;
  name: string | null;
  surname: string | null;
  email?: string;
  freeTextName: string | null;
  assignedAt?: string;
}

export interface ScheduleSpeaker {
  userId: number;
  name: string;
  avatarUrl: string | null;
  enterprises?: { id: number; name: string }[];
}

export function speakerCompanies(speaker: ScheduleSpeaker): { id: number; name: string }[] {
  return speaker.enterprises ?? [];
}

export interface ScheduleEnterprise {
  id: number;
  name: string;
  logoUrl: string | null;
}

export interface PublicScheduleItem {
  id: number;
  title: string;
  description: string | null;
  location: string | null;
  locationI18n?: I18nText | null;
  type: string | null;
  requiresScan?: boolean;
  startsAt: string;
  endsAt: string;
  visibility?: "shown" | "hidden";
  publishAt: string | null;
  remindedAt?: string | null;
  /** Non-staff feeds omit inaccessible tags. */
  audiences?: ScheduleAudience[];
  /** #966. */
  liveActivityAudience?: boolean;
  contactNote?: string | null;
  /** Staff only. */
  notes?: string | null;
  /** Audience-aware feed only. */
  owners?: ScheduleOwner[];
  /** In display order. */
  speakers?: ScheduleSpeaker[];
  /** Without an account (H69). */
  guestSpeakers?: string[];
  /** Staff only (H68). */
  sponsorSlot?: boolean;
  sponsorReference?: boolean;
  claimedBy?: { id: number; name: string } | null;
  /** H68. */
  sponsorActivityId?: number | null;
  /** Only visible ones for non-staff. */
  enterprises?: ScheduleEnterprise[];
  /** Authoring language, the last fallback for display. */
  primaryLanguage: Language;
  titleI18n: Partial<Record<Language, string>>;
  descriptionI18n: Partial<Record<Language, string | null>>;
  createdAt?: string;
  updatedAt?: string;
}

export interface TicketQrPayload {
  userId: number;
  ticketToken: string | null;
  badgeId: string | null;
}

export interface ScheduleInput {
  title: string;
  description?: string | null;
  locationI18n: I18nText;
  type?: string | null;
  requiresScan?: boolean;
  startsAt: string;
  endsAt: string;
  visibility: "shown" | "hidden";
  publishAt?: string | null;
  audiences?: ScheduleAudience[];
  /** #966. */
  liveActivityAudience?: boolean;
  contactNote?: string | null;
  notes?: string | null;
  /** Replace-all; order is display order. */
  speakerUserIds?: number[];
  enterpriseIds?: number[];
  /** H50: what the text is written in, never left for the API to guess. */
  titleLanguage: Language;
  rsvp?: { enabled: boolean; kinds: RsvpKind[]; roleIds?: number[] };
  /** H69. */
  guestSpeakers?: string[];
  /** H68. */
  sponsorSlot?: boolean;
  /** H68. */
  sponsorReference?: boolean;
}

type Untitled = { title?: undefined; description?: undefined; titleLanguage?: undefined };
/** H50: a new text always says its language. */
export type SchedulePatch = Partial<Omit<ScheduleInput, keyof Untitled>> &
  (Pick<ScheduleInput, keyof Untitled> | Untitled) & {
    location?: string | null;
    translations?: ScheduleTranslationChanges;
  };

export type { ScheduleTranslations } from "@hackos/shared/schedule-form";

import type {
  ScheduleAudience,
  ScheduleTranslationChanges,
  ScheduleTranslations,
} from "@hackos/shared/schedule-form";

/** H50. */
export { resolveScheduleText } from "@hackos/shared/localized-text";

interface CheckInResult {
  userId: number;
  badgeId: string;
  method: "qr" | "manual" | "nfc";
  checkInLogId: number;
  checkedInAt: string;
  presenceEntryAt: string | null;
  name: string | null;
  surname: string | null;
}

interface RotateBadgeResult {
  userId: number;
  oldBadge: string | null;
  newBadge: string;
  voidedPasses: number;
}

export const logisticsApi = {
  listPeople: (params: { q?: string; limit: number; offset: number }) =>
    api.get<{ items: PersonDirectoryEntry[]; total: number }>("/api/logistics/people", {
      query: params,
    }),
  lookupUser: (userId: number) =>
    api.post<AccreditationLookup>("/api/accreditation/lookup-user", { userId }),
  accreditationStats: () =>
    api.get<{ byRole: AccreditationRoleCount[] }>("/api/accreditation/stats"),
  checkInUser: (body: { userId: number; badgeId: string; method: "qr" | "manual" | "nfc" }) =>
    api.post<CheckInResult>("/api/accreditation/check-in-user", body),
  rotate: (body: { userId: number; currentBadgeId?: string; newBadgeId: string }) =>
    api.post<RotateBadgeResult>("/api/accreditation/rotate", body),
  removeBadge: (body: { userId: number }) => api.post("/api/accreditation/remove", body),
  presenceLookup: (badgeId: string) =>
    api.post<PresenceLookup>("/api/presence/lookup", { badgeId }),
  presenceScan: (body: { badgeId: string; kind: "in" | "out"; scannedAt?: string }) =>
    api.post<PresenceScanResult>("/api/presence/scan", body),
  presenceEstimate: () => api.get<PresenceEstimate>("/api/presence/estimate"),
  presenceHours: () => api.get<PresenceHours[]>("/api/presence/hours"),
  presenceOpenSessions: () => api.get<{ items: OpenPresenceSession[] }>("/api/presence/open"),
  presenceConflicts: () => api.get<{ items: PresenceRepair[] }>("/api/presence/conflicts"),
  presenceTimeline: (userId: number, signal?: AbortSignal) =>
    api.get<PresenceTimelineData>(`/api/presence/timeline/${userId}`, { signal }),
  createPresenceSignal: (
    userId: number,
    body:
      | { kind: "in" | "out"; occurredAt: string; notes?: string | null }
      | { kind: "activity"; activityId: number; occurredAt: string; notes?: string | null },
  ) =>
    api.post<{ source: "door" | "activity"; id: number }>(`/api/presence/signals/${userId}`, body),
  updateTimeLog: (
    id: number,
    body: { kind?: "in" | "out"; scannedAt?: string; notes?: string | null },
  ) => api.patch<TimeLogUpdateResult>(`/api/presence/logs/${id}`, body),
  deleteTimeLog: (id: number) => api.delete<{ deleted: true }>(`/api/presence/logs/${id}`),
  updatePresenceActivity: (
    id: number,
    body: { activityId?: number; occurredAt?: string; notes?: string | null },
  ) => api.patch<{ id: number; userId: number }>(`/api/presence/activity-logs/${id}`, body),
  deletePresenceActivity: (id: number) =>
    api.delete<{ deleted: true }>(`/api/presence/activity-logs/${id}`),
  stats: () => api.get<LogisticsStats>("/api/logistics/stats"),
  mealPlans: () => api.get<{ meals: MealPlanSummary[] }>("/api/logistics/meal-plans"),
  staffScanRanking: () =>
    api.get<{ items: StaffScanRankingRow[] }>("/api/logistics/stats/by-staff"),
  scannableActivities: (category?: "meal" | "activity") =>
    api.get<{ items: ScannableActivity[]; summary: ScannableSummary }>(
      "/api/activities/scannable",
      {
        query: category ? { category } : undefined,
      },
    ),
  /** Omits cookies to match the endpoint's `*` CORS contract. */
  publicSchedule: () => api.get<{ items: PublicScheduleItem[] }>("/api/public/activities"),
  // H59: viewer's audience permissions; TV stays on the public projection.
  viewerSchedule: () =>
    api.get<{ items: PublicScheduleItem[] }>("/api/public/activities", { credentials: "include" }),
  schedule: () => api.get<{ items: PublicScheduleItem[] }>("/api/schedule"),
  createSchedule: (body: ScheduleInput) =>
    api.post<PublicScheduleItem>("/api/schedule", { ...body }),
  updateSchedule: (id: number, body: SchedulePatch) =>
    api.patch<PublicScheduleItem>(`/api/schedule/${id}`, { ...body }),
  deleteSchedule: (id: number) => api.delete<{ deleted: true }>(`/api/schedule/${id}`),
  saveScheduleTranslations: (id: number, translations: ScheduleTranslations) =>
    api.put<PublicScheduleItem>(`/api/schedule/${id}/translations`, { translations }),
  setScheduleVisibility: (ids: number[], visibility: "shown" | "hidden") =>
    api.post<{ ids: number[]; visibility: "shown" | "hidden"; updated: number }>(
      "/api/schedule/visibility",
      { ids, visibility },
    ),
  setScheduleBulkPublishAt: (ids: number[], publishAt: string | null) =>
    api.post<{ ids: number[]; publishAt: string | null; updated: number }>(
      "/api/schedule/publish-at",
      { ids, publishAt },
    ),
  scheduleOwners: (id: number, signal?: AbortSignal) =>
    api.get<{ owners: ScheduleOwner[] }>(`/api/schedule/${id}/owners`, { signal }),
  addScheduleOwner: (id: number, input: { userId: number } | { freeTextName: string }) =>
    api.post<ScheduleOwner>(`/api/schedule/${id}/owners`, input),
  removeScheduleOwner: (id: number, ownerId: number) =>
    api.delete<void>(`/api/schedule/${id}/owners/${ownerId}`),
  scheduleOwnerCandidates: (q: string, limit = 8) =>
    api.get<{
      users: {
        id: number;
        email: string;
        name: string | null;
        surname: string | null;
        photoUrl: string | null;
      }[];
    }>("/api/schedule/owner-candidates", { query: { q, limit } }),
  myTicket: () => api.get<TicketQrPayload>("/api/me/ticket"),
  googleWalletSaveUrl: (purpose: "ticket" | "badge") =>
    api.get<{ saveUrl: string }>(`/api/me/wallet/google/${purpose}`),
  userTicket: (userId: number, signal?: AbortSignal) =>
    api.get<TicketQrPayload>(`/api/users/${userId}/ticket`, { signal }),
};

/** H59. */
export const uiPrefsApi = {
  get: () => api.get<Record<string, unknown>>("/api/me/ui-prefs"),
  set: (key: string, value: unknown) =>
    api.patch<Record<string, unknown>>("/api/me/ui-prefs", { key, value }),
};

export function personName(
  card: Pick<PersonCard, "name" | "surname"> & { userId?: number },
  t: Translate,
): string {
  return (
    [card.name, card.surname].filter(Boolean).join(" ") ||
    (card.userId == null ? t("unknownPerson") : t("userNumberFallback", { id: card.userId }))
  );
}
