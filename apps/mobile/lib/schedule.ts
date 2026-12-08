import { activityKind, toActivityKind } from "@hackos/shared/activity-kinds";
import type { Language } from "@hackos/shared/locale";
import type { SymbolViewProps } from "@/components/symbol";
import { apiFetch } from "./api";
import type { CompanyRef, ScheduleSpeaker } from "./company";
import type { useLocale } from "./i18n";
import { durationMinutes } from "./presence-timeline";

type Translate = ReturnType<typeof useLocale>["t"];

/** The schedule has no push channel on mobile: screens refetch this often while focused. */
export const SCHEDULE_POLL_MS = 60_000;
/** A schedule read younger than this is reused when a screen regains focus while the stream is up. */
export const SCHEDULE_FRESH_MS = 60_000;

export type { ScheduleAudience } from "@hackos/shared/schedule-form";

import type { ScheduleAudience } from "@hackos/shared/schedule-form";

export interface ScheduleItem {
  id: number;
  title: string;
  description: string | null;
  location: string | null;
  type: string | null;
  startsAt: string;
  endsAt: string;
  audiences: ScheduleAudience[];
  publishAt?: string | null;
  contactNote?: string | null;
  notes?: string | null;
  owners?: ScheduleOwner[];
  /** Staff-only — present when the caller is staff, telling a draft apart from a live item. */
  visibility?: "shown" | "hidden";
  /** Language `title`/`description` are authored in — every viewer resolves their own display text: preferred language, else English, else this. */
  primaryLanguage: Language;
  titleI18n: Partial<Record<Language, string>>;
  descriptionI18n: Partial<Record<Language, string | null>>;
  /** Speakers (users), ordered; absent on a cached or older payload. */
  speakers?: ScheduleSpeaker[];
  /** Companies linked to the item, with or without a speaker. */
  enterprises?: CompanyRef[];
}

/** Complete management record, present on `GET /api/schedule`. */
export interface AdminScheduleItem extends ScheduleItem {
  requiresScan: boolean;
  /** H25: the item's activity; only the staff list sends it. */
  activityId?: number | null;
  visibility: "shown" | "hidden";
  publishAt: string | null;
  contactNote: string | null;
  notes: string | null;
  owners: ScheduleOwner[];
  /** Whether the item's audience gets an attendee Live Activity (#966). */
  liveActivityAudience?: boolean;
}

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
}

export type {
  ScheduleInput,
  ScheduleTranslation,
  ScheduleTranslations,
} from "@hackos/shared/schedule-form";

import type { ScheduleInput, ScheduleTranslations } from "@hackos/shared/schedule-form";

/** Replace one item in the in-memory/offline schedule snapshot after a save. */
export function upsertScheduleItem(
  current: ScheduleItem[] | null,
  updated: ScheduleItem,
): ScheduleItem[] {
  if (!current) return [updated];
  const index = current.findIndex((item) => item.id === updated.id);
  if (index === -1) return [...current, updated];
  return current.map((item, itemIndex) => (itemIndex === index ? updated : item));
}

/**
 * Resolves what a viewer sees for a schedule item's title/description (H50
 * extension): their preferred language if translated, else English, else the
 * item's primary (authored) language — never blank, since primaryLanguage's
 * canonical `title`/`description` is always filled.
 */
export { resolveScheduleText } from "@hackos/shared/localized-text";

/** H50 extension: whether automatic translation is configured for this deployment. */
export async function fetchScheduleTranslateAvailability(): Promise<boolean> {
  const response = await apiFetch<{ available: boolean }>("/api/schedule/translate-availability");
  return response.available;
}

/**
 * Machine-translates arbitrary title+description content into
 * targetLanguages, auto-detecting the source language — content-scoped (no
 * id), so both the create and edit forms can call it before the item is
 * saved. Doesn't persist; save the result via saveScheduleTranslations.
 */
export async function translateScheduleContent(body: {
  title: string;
  description?: string | null;
  targetLanguages: Language[];
}): Promise<ScheduleTranslations> {
  return apiFetch<ScheduleTranslations>("/api/schedule/translate", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  });
}

/** Manually saves/redoes one or more locales' title/description without touching the others. */
export async function saveScheduleTranslations(
  id: number,
  translations: ScheduleTranslations,
): Promise<AdminScheduleItem> {
  return apiFetch<AdminScheduleItem>(`/api/schedule/${id}/translations`, {
    method: "PUT",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ translations }),
  });
}

export async function fetchPublicSchedule(): Promise<ScheduleItem[]> {
  const response = await apiFetch<{ items: ScheduleItem[] }>("/api/public/activities");
  return response.items;
}

/** Full run-of-show, `SCHEDULE_READ` or `SCHEDULE_MANAGE` — includes drafts and staff-only fields. */
export async function fetchAdminSchedule(): Promise<AdminScheduleItem[]> {
  const response = await apiFetch<{ items: AdminScheduleItem[] }>("/api/schedule");
  return response.items;
}

/** Creating an item can also start asking attendance of some roles (same call as the web form). */
export type ScheduleCreateInput = ScheduleInput & {
  rsvp?: { enabled: boolean; kinds: string[]; roleIds: number[] };
};

export async function createScheduleItem(body: ScheduleCreateInput): Promise<AdminScheduleItem> {
  return apiFetch<AdminScheduleItem>("/api/schedule", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  });
}

export async function updateScheduleItem(
  id: number,
  body: Partial<ScheduleInput>,
): Promise<AdminScheduleItem> {
  return apiFetch<AdminScheduleItem>(`/api/schedule/${id}`, {
    method: "PATCH",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  });
}

export async function deleteScheduleItem(id: number): Promise<void> {
  await apiFetch<{ deleted: true }>(`/api/schedule/${id}`, { method: "DELETE" });
}

export async function fetchScheduleOwnerCandidates(
  q: string,
  limit = 8,
): Promise<{ id: number; email: string; name: string | null; surname: string | null }[]> {
  const response = await apiFetch<{
    users: { id: number; email: string; name: string | null; surname: string | null }[];
  }>(`/api/schedule/owner-candidates?q=${encodeURIComponent(q)}&limit=${limit}`);
  return response.users;
}

/** The publicly visible roles an item can be addressed to (staff only). */
export async function fetchScheduleAudienceRoles(): Promise<{ id: number; name: string }[]> {
  return apiFetch<{ id: number; name: string }[]>("/api/schedule/audience-roles");
}

/** Who is asked for attendance at an item (`/api/schedule/:id/rsvp`); only the fields the form edits. */
export interface ScheduleRsvpSettings {
  enabled: boolean;
  kinds: string[];
  roleIds: number[];
  nameI18n: Record<string, string> | null;
  descriptionI18n: Record<string, string> | null;
  rsvpDate: string | null;
  closesAt: string | null;
}

export async function fetchScheduleRsvp(scheduleId: number): Promise<ScheduleRsvpSettings> {
  return apiFetch<ScheduleRsvpSettings>(`/api/schedule/${scheduleId}/rsvp`);
}

export async function saveScheduleRsvp(
  scheduleId: number,
  current: ScheduleRsvpSettings,
  next: { enabled: boolean; roleIds: number[] },
): Promise<void> {
  await apiFetch(`/api/schedule/${scheduleId}/rsvp`, {
    method: "PUT",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({
      enabled: next.enabled,
      kinds: current.kinds,
      roleIds: next.roleIds,
      nameI18n: current.nameI18n,
      descriptionI18n: current.descriptionI18n,
      rsvpDate: current.rsvpDate,
      closesAt: current.closesAt,
    }),
  });
}

export async function addScheduleOwner(
  scheduleId: number,
  input: { userId: number } | { freeTextName: string },
): Promise<ScheduleOwner> {
  return apiFetch<ScheduleOwner>(`/api/schedule/${scheduleId}/owners`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(input),
  });
}

export async function removeScheduleOwner(scheduleId: number, ownerId: number): Promise<void> {
  await apiFetch(`/api/schedule/${scheduleId}/owners/${ownerId}`, { method: "DELETE" });
}

export { scheduleTypeLabel } from "@hackos/shared/display-labels";

/**
 * SF Symbol for a schedule item's category (Android aliases live in
 * components/symbol.tsx, where the registry's symbols are mandatory at
 * compile time). Categories this build doesn't know — older rows, retired
 * kinds — get `fallback`. The cast is unavoidable: expo-symbols' name union
 * isn't referenceable from the shared package.
 */
export function activityKindSymbol(
  category: string | null | undefined,
  fallback: SymbolViewProps["name"] = "sparkles",
): SymbolViewProps["name"] {
  const kind = toActivityKind(category);
  return kind ? (activityKind(kind).symbol as SymbolViewProps["name"]) : fallback;
}

/** `1 h 30 min` / `45 min` — the wall-clock length of a schedule item. */
export function scheduleDurationLabel(
  item: Pick<ScheduleItem, "startsAt" | "endsAt">,
  t: Translate,
) {
  const minutes = durationMinutes(item.startsAt, item.endsAt);
  if (minutes < 60) return t("scheduleDurationMinutes", { minutes: String(minutes) });
  const hours = Math.floor(minutes / 60);
  const remainder = minutes % 60;
  return remainder
    ? t("scheduleDurationHoursMinutes", { hours: String(hours), minutes: String(remainder) })
    : t("scheduleDurationHours", { hours: String(hours) });
}

/** H45: where an activity stands against the clock; nothing once over or more than a day away. */
export function scheduleLiveStatus(
  item: Pick<ScheduleItem, "startsAt" | "endsAt">,
  now: number,
  t: Translate,
): { label: string; time: string; live: boolean } | null {
  const start = Date.parse(item.startsAt);
  const end = Date.parse(item.endsAt);
  // Rounded up: a countdown with seconds left reads "1 min", never "0 min".
  const span = (from: number, to: number) =>
    scheduleDurationLabel(
      {
        startsAt: new Date(from).toISOString(),
        endsAt: new Date(from + Math.ceil((to - from) / 60_000) * 60_000).toISOString(),
      },
      t,
    );
  if (now >= end) return null;
  if (now >= start)
    return {
      label: t("scheduleLiveLabel"),
      time: `${t("scheduleEndsInLabel")} ${span(now, end)}`,
      live: true,
    };
  if (start - now > 24 * 60 * 60_000) return null;
  return { label: t("scheduleStartsInLabel"), time: span(now, start), live: false };
}

/** Collapses runs of 2+ blank lines down to one, so author-added gaps don't render as dead space. */
export function collapseBlankLines(text: string): string {
  return text.replace(/\n{3,}/g, "\n\n");
}
