import { api } from "@/lib/api";
import type { I18nText } from "@/lib/i18n";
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
  /** The role's actual name, or null when the person has no visible role (H8). */
  role: string | null;
  count: number;
}

/** Fields the person search can return; pass the ones your station needs. */
type PersonSearchField = "email" | "badgeId" | "dni" | "shirtSize" | "notes" | "confirmed";

export interface PersonSearchResult {
  userId: number;
  name: string | null;
  surname: string | null;
  matchedBy: "ticket" | "badge" | "badge_history" | "profile";
  /** Requested fields (defaults: email, badgeId, confirmed). */
  email?: string | null;
  badgeId?: string | null;
  dni?: string | null;
  shirtSize?: string | null;
  notes?: string | null;
  confirmed?: boolean;
}

/** Full roster row for the logistics people finder — mirrors the mobile scanner directory. */
export interface PersonDirectoryEntry {
  userId: number;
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

export interface PresenceEstimate {
  at: string;
  presentCount: number;
  present: number[];
}

export interface PresenceLookup extends Omit<PersonCard, "userId"> {
  /** Omitted for a removal-pending account to avoid retaining its identity after exit. */
  userId?: number;
  badgeId: string;
  /** Removal-pending accounts are exit-only and carry no user id. */
  pendingExit?: true;
  /** Whether the presence estimate currently has this person inside. */
  present: boolean;
  /** Ground truth: when their currently-open door session started, or null
   * if it's closed. An 'in' scan is rejected while this is set. */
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
  /** True when `end` is a real door 'out' scan; false when it's an estimate
   * (inferred from a gap, or the session is still open). */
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
  // null = system-generated log (event-end automatic exit, H24)
  scannedBy: { userId: number; name: string | null; surname: string | null } | null;
}

export interface PresenceTimelineSignal {
  id: number;
  source: "door" | "activity";
  kind: "in" | "out" | "activity" | "help";
  occurredAt: string;
  activityId: number | null;
  activityName: string | null;
  category: string | null;
  notes: string | null;
  // null = system-generated log (event-end automatic exit, H24)
  recordedBy: { userId: number; name: string | null; surname: string | null } | null;
}

export interface PresenceCertaintyWindow {
  start: string;
  deadline: string;
  securedUntil: string | null;
  status: "secured" | "provisional" | "invalid";
  openedBy: "in" | "activity";
  closedBy: "in" | "out" | "activity" | null;
  /** Invalidated by an illegal in→in sequence (H24). */
  conflict: boolean;
}

/** Illegal in→in pair (H24): insert the missing exit/activity inside (from, to). */
export interface PresenceConflict {
  firstLogId: number;
  secondLogId: number;
  from: string;
  to: string;
}

export interface PresenceTimelineData {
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
  /** Latest open-door time-log id; identity-free and unique per session row. */
  sessionId: number;
  /** Omitted for a removal-pending account; its row is exit-only. */
  userId?: number;
  name: string | null;
  surname: string | null;
  since: string;
  lastSignal: string;
  /** Removal-pending accounts are exit-only and carry no user id. */
  pendingExit?: true;
  /** No supporting signal (door or activity) for longer than the
   * suspicious-gap window — flagged for staff to double-check, not
   * auto-closed. */
  stale: boolean;
}

export interface ActivityScanResult {
  registered: boolean;
  firstTime: boolean;
  repeat: boolean;
  timesEaten: number;
  card: PersonCard;
  message?: string;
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

/** UTC-hour instant (ISO) and its count. */
export interface HourlyBucket {
  bucket: string;
  n: number;
}

/** #933: planned sponsor headcount for one meal (GET /api/logistics/meal-plans). */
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

interface ScannableActivity {
  activityId: number;
  name: string;
  category: string;
  /** Total scans / servings logged. */
  count: number;
  /** Distinct people who passed through. */
  distinctPeople: number;
  /** count - distinctPeople (repeat servings / re-scans). */
  repeats: number;
}

export type { ScheduleAudience };
/**
 * Either a real hackOS account (userId set, name/surname/email from `users`)
 * or a free-text name with no login (freeTextName set) — never both.
 */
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
  /** A person may belong to several sponsors. */
  enterprises?: { id: number; name: string }[];
  /** Legacy single-company shape, tolerated until every API build sends `enterprises`. */
  enterpriseId?: number | null;
  enterpriseName?: string | null;
}

/** The companies a speaker represents, from either API shape. */
export function speakerCompanies(speaker: ScheduleSpeaker): { id: number; name: string }[] {
  if (speaker.enterprises) return speaker.enterprises;
  return speaker.enterpriseId != null && speaker.enterpriseName
    ? [{ id: speaker.enterpriseId, name: speaker.enterpriseName }]
    : [];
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
  type: string | null;
  requiresScan?: boolean;
  startsAt: string;
  endsAt: string;
  visibility?: "shown" | "hidden";
  publishAt: string | null;
  remindedAt?: string | null;
  /** Audience tags projected for this caller; non-staff feeds omit inaccessible tags. */
  audiences?: ScheduleAudience[];
  /** #966: whether this activity shows a countdown Live Activity to its audience. */
  liveActivityAudience?: boolean;
  contactNote?: string | null;
  /** Staff-only free-form notes — the run-of-show's "observations" column. */
  notes?: string | null;
  /** Only present on the audience-aware feed, when the caller shares a non-public audience. */
  owners?: ScheduleOwner[];
  /** Users speaking at the activity, in display order. */
  speakers?: ScheduleSpeaker[];
  /** Speakers without an account, by name (H69). */
  guestSpeakers?: string[];
  /** Staff-only (H68): whether a company can claim the item, and which did. */
  sponsorSlot?: boolean;
  sponsorReference?: boolean;
  claimedBy?: { id: number; name: string } | null;
  /** H68: the company activity placed here; absent when the feed does not say. */
  sponsorActivityId?: number | null;
  /** Companies linked to the activity (only visible ones for non-staff). */
  enterprises?: ScheduleEnterprise[];
  /** Language `title`/`description` are authored in — every viewer resolves their own display text: preferred language, else English, else this. */
  primaryLanguage: Language;
  titleI18n: Partial<Record<Language, string>>;
  descriptionI18n: Partial<Record<Language, string | null>>;
  createdAt?: string;
  updatedAt?: string;
}

interface MealScanBatchResult {
  batchId: number;
  accepted: number;
  duplicate: number;
  queued: boolean;
}

export interface TicketQrPayload {
  userId: number;
  ticketToken: string | null;
  badgeId: string | null;
}

export interface ScheduleInput {
  title: string;
  description?: string | null;
  location?: string | null;
  type?: string | null;
  requiresScan?: boolean;
  startsAt: string;
  endsAt: string;
  visibility: "shown" | "hidden";
  publishAt?: string | null;
  audiences?: ScheduleAudience[];
  /** #966: whether this activity shows a countdown Live Activity to its audience. */
  liveActivityAudience?: boolean;
  contactNote?: string | null;
  notes?: string | null;
  /** Replace-all speakers (order = display order) and linked companies. */
  speakerUserIds?: number[];
  enterpriseIds?: number[];
  /** Language `title`/`description` are written in, when it isn't the editor's own (single-language entry). */
  titleLanguage?: Language;
  /** Create the item already asking attendance to these kinds. */
  rsvp?: { enabled: boolean; kinds: RsvpKind[]; roleIds?: number[] };
  /** Speakers without an account, by name (H69). */
  guestSpeakers?: string[];
  /** H68: a company can claim the item. */
  sponsorSlot?: boolean;
  /** H68: shown to companies in the slot agenda as context. */
  sponsorReference?: boolean;
}

export type { ScheduleTranslations } from "@hackos/shared/schedule-form";

import type { ScheduleAudience, ScheduleTranslations } from "@hackos/shared/schedule-form";

/**
 * Resolves what a viewer sees for a schedule item's title/description (H50
 * extension): their preferred language if translated, else English, else the
 * item's primary (authored) language — never blank, since primaryLanguage's
 * canonical `title`/`description` is always filled.
 */
export { resolveScheduleText } from "@hackos/shared/localized-text";

export const logisticsApi = {
  searchPeople: (q: string, fields?: PersonSearchField[]) =>
    api.post<{ results: PersonSearchResult[] }>("/api/logistics/people/search", { q, fields }),
  listPeople: (params: { q?: string; limit: number; offset: number }) =>
    api.get<{ items: PersonDirectoryEntry[]; total: number }>("/api/logistics/people", {
      query: params,
    }),
  lookup: (ticketToken: string) =>
    api.post<AccreditationLookup>("/api/accreditation/lookup", { ticketToken }),
  lookupUser: (userId: number) =>
    api.post<AccreditationLookup>("/api/accreditation/lookup-user", { userId }),
  accreditationStats: () =>
    api.get<{ byRole: AccreditationRoleCount[] }>("/api/accreditation/stats"),
  checkIn: (body: { ticketToken: string; badgeId: string; method: "qr" | "manual" | "nfc" }) =>
    api.post<CheckInResult>("/api/accreditation/check-in", body),
  checkInUser: (body: { userId: number; badgeId: string; method: "qr" | "manual" | "nfc" }) =>
    api.post<CheckInResult>("/api/accreditation/check-in-user", body),
  rotate: (body: {
    userId?: number;
    currentBadgeId?: string;
    newBadgeId: string;
    reason: string;
  }) => api.post<RotateBadgeResult>("/api/accreditation/rotate", body),
  presenceLookup: (badgeId: string) =>
    api.post<PresenceLookup>("/api/presence/lookup", { badgeId }),
  presenceScan: (body: { badgeId: string; kind: "in" | "out"; scannedAt?: string }) =>
    api.post<PresenceScanResult>("/api/presence/scan", body),
  presenceEstimate: () => api.get<PresenceEstimate>("/api/presence/estimate"),
  presenceHours: () => api.get<PresenceHours[]>("/api/presence/hours"),
  presenceOpenSessions: () => api.get<{ items: OpenPresenceSession[] }>("/api/presence/open"),
  presenceLogs: (userId: number) =>
    api.get<{ items: TimeLogEntry[] }>(`/api/presence/logs/${userId}`),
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
    api.get<{ items: ScannableActivity[] }>("/api/activities/scannable", {
      query: category ? { category } : undefined,
    }),
  /** Public schedule reads always omit session cookies, matching its `*` CORS contract. */
  publicSchedule: () => api.get<{ items: PublicScheduleItem[] }>("/api/public/activities"),
  // H59: program views use the viewer's audience permissions; TV stays on the public projection.
  viewerSchedule: () =>
    api.get<{ items: PublicScheduleItem[] }>("/api/public/activities", { credentials: "include" }),
  schedule: () => api.get<{ items: PublicScheduleItem[] }>("/api/schedule"),
  createSchedule: (body: ScheduleInput) =>
    api.post<PublicScheduleItem>("/api/schedule", { ...body }),
  updateSchedule: (id: number, body: Partial<ScheduleInput>) =>
    api.patch<PublicScheduleItem>(`/api/schedule/${id}`, { ...body }),
  deleteSchedule: (id: number) => api.delete<{ deleted: true }>(`/api/schedule/${id}`),
  scheduleTranslateAvailability: () =>
    api.get<{ available: boolean }>("/api/schedule/translate-availability"),
  translateScheduleContent: (body: {
    title: string;
    description?: string | null;
    targetLanguages: Language[];
  }) => api.post<ScheduleTranslations>("/api/schedule/translate", body),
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
  scheduleOwners: (id: number) =>
    api.get<{ owners: ScheduleOwner[] }>(`/api/schedule/${id}/owners`),
  addScheduleOwner: (id: number, input: { userId: number } | { freeTextName: string }) =>
    api.post<ScheduleOwner>(`/api/schedule/${id}/owners`, input),
  removeScheduleOwner: (id: number, ownerId: number) =>
    api.delete<void>(`/api/schedule/${id}/owners/${ownerId}`),
  scheduleOwnerCandidates: (q: string, limit = 8) =>
    api.get<{
      users: { id: number; email: string; name: string | null; surname: string | null }[];
    }>("/api/schedule/owner-candidates", { query: { q, limit } }),
  activityScan: (
    activityId: number,
    body: { badgeId: string; allowRepeat?: boolean; scannedAt?: string },
  ) => api.post<ActivityScanResult>(`/api/activities/${activityId}/scan`, body),
  mealBatch: (
    activityId: number,
    body: {
      deviceId: string;
      scans: Array<{
        clientScanId: string;
        badgeId: string;
        allowRepeat?: boolean;
        scannedAt?: string;
      }>;
    },
  ) => api.post<MealScanBatchResult>(`/api/activities/${activityId}/meal-scans/batch`, body),
  myTicket: () => api.get<TicketQrPayload>("/api/me/ticket"),
  googleWalletSaveUrl: (purpose: "ticket" | "badge") =>
    api.get<{ saveUrl: string }>(`/api/me/wallet/google/${purpose}`),
  userTicket: (userId: number, signal?: AbortSignal) =>
    api.get<TicketQrPayload>(`/api/users/${userId}/ticket`, { signal }),
};

/** Per-account UI preferences (H59) — cross-device sync for things like the schedule table's column config. */
export const uiPrefsApi = {
  get: () => api.get<Record<string, unknown>>("/api/me/ui-prefs"),
  set: (key: string, value: unknown) =>
    api.patch<Record<string, unknown>>("/api/me/ui-prefs", { key, value }),
};

export function personName(
  card: Pick<PersonCard, "name" | "surname"> & { userId?: number },
): string {
  return (
    [card.name, card.surname].filter(Boolean).join(" ") ||
    (card.userId == null ? "Unknown user" : `User #${card.userId}`)
  );
}
