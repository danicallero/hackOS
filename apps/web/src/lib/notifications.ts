/**
 * Typed client for the notifications/announcements/audit API (H50, H51,
 * H53). Thin wrappers over `@/lib/api` mirroring the read shapes in
 * `apps/api/src/modules/notifications/*`. Keep these in sync with the
 * backend; when a shape is unclear, read the module.
 */
import { api } from "./api";
import { loadAllPages } from "./load-all-pages";
import type { Language } from "./types";

export type NotificationChannel = "in_app" | "email" | "push";
type AnnouncementScreenPlacement = "none" | "embedded" | "fullscreen";
type AnnouncementTranslations = Partial<Record<Language, { title: string; body: string }>>;
interface AnnouncementRecipient {
  id: number;
  name: string | null;
  surname: string | null;
  email: string;
}

export interface Announcement {
  id: number;
  author_id: number;
  title: string;
  body: string;
  translations: AnnouncementTranslations | null;
  notify_users: boolean;
  screen_placement: AnnouncementScreenPlacement;
  publish_at: string | null;
  expires_at: string | null;
  fanned_out_at: string | null;
  role_ids: number[];
  intolerance_ids: number[];
  channels: NotificationChannel[];
  created_at: string;
  /** Only populated by the single-announcement GET (edit modal hydration). */
  recipients?: AnnouncementRecipient[];
}

export type { AnnouncementFormValues as AnnouncementInput } from "@hackos/shared/announcement-form";

import type { AnnouncementFormValues as AnnouncementInput } from "@hackos/shared/announcement-form";

/** The outbox row itself IS the inbox item; `read_at` doubles as the read marker. */
export interface InboxItem {
  id: number;
  category: string;
  payload: unknown;
  status: string;
  sent_at: string | null;
  read_at: string | null;
  created_at: string;
}

export interface PreferenceOverride {
  category: string;
  channel: NotificationChannel;
  enabled: boolean;
}

export interface PreferencesResponse {
  channels: NotificationChannel[];
  mandatoryCategories: string[];
  /** Categories whose email is off while a mobile device is registered (H51). */
  emailOptInCategories: string[];
  hasPushDevice: boolean;
  onboardingRequired: boolean;
  overrides: PreferenceOverride[];
}

/** Categories every user sees in the matrix even with zero override rows (mirrors service.ts STATIC_CATEGORIES). "schedule" is the shared channel config for all activity reminders (H51 rework). */
export const STATIC_CATEGORIES = [
  "announcements",
  "application",
  "challenge",
  "schedule",
  "helpdesk",
];

export interface AuditRow {
  id: number;
  actor_id: number | null;
  actor_kind?: string;
  initiated_by?: number | null;
  initiator_name?: string | null;
  changed_fields?: string[];
  request_id?: string | null;
  last_edited_at?: string | null;
  actor_name: string | null;
  actor_surname: string | null;
  actor_email: string | null;
  entity_type: string;
  entity_id: string;
  /** Current name of a catalog subject (university, enterprise, …), when it has one. */
  entity_label?: string | null;
  action: string;
  source: string | null;
  before: unknown;
  after: unknown;
  reason: string | null;
  ip: string | null;
  user_agent: string | null;
  created_at: string;
}

interface AuditFilters {
  requestId?: string;
  entityType?: string;
  entityId?: string;
  actorId?: number;
  subjectUserId?: number;
  userId?: number;
  actorQuery?: string;
  action?: string;
  dateFrom?: string;
  dateTo?: string;
  limit: number;
  offset: number;
}

export interface AuditVocabularyEntry {
  action: string;
  entity_type: string;
}

export const notificationsApi = {
  listAnnouncements: () =>
    loadAllPages((page) =>
      api.get<{ items: Announcement[]; total: number }>("/api/announcements", { query: page }),
    ).then((items) => ({ items })),
  getAnnouncement: (id: number) => api.get<Announcement>(`/api/announcements/${id}`),
  createAnnouncement: (body: AnnouncementInput) =>
    api.post<Announcement>("/api/announcements", { ...body }),
  updateAnnouncement: (id: number, body: Partial<AnnouncementInput>) =>
    api.put<Announcement>(`/api/announcements/${id}`, { ...body }),
  deleteAnnouncement: (id: number) => api.delete<{ ok: true }>(`/api/announcements/${id}`),
  recipientCandidates: (q: string, limit = 20) =>
    api.get<{ users: AnnouncementRecipient[] }>("/api/announcements/recipient-candidates", {
      query: { q, limit },
    }),
  targetingOptions: () =>
    api.get<{ roles: Array<{ id: number; name: string }> }>("/api/announcements/targeting-options"),

  translateAvailability: () =>
    api.get<{ available: boolean }>("/api/announcements/translate-availability"),
  translateAnnouncement: (body: {
    title: string;
    body: string;
    sourceLanguage: Language;
    targetLanguages: Language[];
  }) => api.post<{ translations: AnnouncementTranslations }>("/api/announcements/translate", body),

  listInbox: (opts: { unread?: boolean; limit: number; offset: number }) =>
    api.get<{ items: InboxItem[]; total: number }>("/api/me/notifications", {
      query: { unread: opts.unread, limit: opts.limit, offset: opts.offset },
    }),
  markInboxRead: (id: number) =>
    api.post<{ id: number; read_at: string }>(`/api/me/notifications/${id}/read`),
  deleteInbox: (id: number) => api.delete<{ id: number }>(`/api/me/notifications/${id}`),

  getPreferences: () => api.get<PreferencesResponse>("/api/me/notification-preferences"),
  setPreferences: (items: PreferenceOverride[]) =>
    api.put<PreferencesResponse>("/api/me/notification-preferences", { preferences: items }),
  completeOnboarding: (items: PreferenceOverride[]) =>
    api.post<PreferencesResponse>("/api/me/notification-preferences/onboarding", {
      preferences: items,
    }),

  queryAudit: (filters: AuditFilters) =>
    api.get<{ items: AuditRow[]; total: number }>("/api/audit", { query: { ...filters } }),
  getAuditActions: () => api.get<{ items: AuditVocabularyEntry[] }>("/api/audit/actions"),
  getAuditEntry: (id: number) => api.get<AuditRow>(`/api/audit/${id}`),
};
