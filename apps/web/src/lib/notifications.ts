// H50, H51, H53: shapes mirror apps/api/src/modules/notifications.
import type { AuditArea } from "@hackos/shared/audit-events";
import type { AuditEntryFacts, AuditNames } from "@hackos/shared/audit-sentence";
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

/** The outbox row is the inbox item; `read_at` is the read marker. */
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

/** Listed even with no override rows; mirrors STATIC_CATEGORIES in the API service (H51). */
export const STATIC_CATEGORIES = [
  "announcements",
  "application",
  "challenge",
  "schedule",
  "helpdesk",
];

export interface AuditRow extends AuditEntryFacts {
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
  source: string | null;
  reason: string | null;
  ip: string | null;
  user_agent: string | null;
  created_at: string;
}

export interface AuditEntry extends AuditRow {
  names: AuditNames;
  /** Written by the same request. */
  related: AuditRow[];
  /** The closest entries about the same thing, newest first. */
  nearby: AuditRow[];
}

export interface AuditFilters {
  requestId?: string;
  entityType?: string;
  entityId?: string;
  actorId?: number;
  subjectUserId?: number;
  userId?: number;
  search?: string;
  /** The history of one thing: "role:3", or "settings". */
  about?: string;
  area?: AuditArea;
  /** Comma-separated `entityType:action` pairs. */
  events?: string;
  action?: string;
  dateFrom?: string;
  dateTo?: string;
  /** Permissions, exports, deletions and edition changes. */
  sensitive?: "true";
}

export interface AuditPage {
  items: AuditRow[];
  names: AuditNames;
  total: number;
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

  listInbox: (opts: { unread?: boolean; limit: number; offset: number }) =>
    api.get<{ items: InboxItem[]; total: number }>("/api/me/notifications", {
      query: { unread: opts.unread, limit: opts.limit, offset: opts.offset },
    }),
  markInboxRead: (id: number) =>
    api.post<{ id: number; read_at: string }>(`/api/me/notifications/${id}/read`),
  markInboxUnread: (id: number) =>
    api.post<{ id: number; read_at: null }>(`/api/me/notifications/${id}/unread`),
  deleteInbox: (id: number) => api.delete<{ id: number }>(`/api/me/notifications/${id}`),

  getPreferences: () => api.get<PreferencesResponse>("/api/me/notification-preferences"),
  setPreferences: (items: PreferenceOverride[]) =>
    api.put<PreferencesResponse>("/api/me/notification-preferences", { preferences: items }),
  completeOnboarding: (items: PreferenceOverride[]) =>
    api.post<PreferencesResponse>("/api/me/notification-preferences/onboarding", {
      preferences: items,
    }),

  queryAudit: (query: AuditFilters & { limit: number; offset: number }) =>
    api.get<AuditPage>("/api/audit", { query: { ...query } }),
  /** The newest entries that match, up to the API's limit. Leaves an entry of its own. */
  exportAudit: (filters: AuditFilters) => api.post<AuditPage>("/api/audit/export", { ...filters }),
  getAuditActions: () => api.get<{ items: AuditVocabularyEntry[] }>("/api/audit/actions"),
  getAuditEntry: (id: number) => api.get<AuditEntry>(`/api/audit/${id}`),
};
