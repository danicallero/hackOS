import type { Language } from "./locale.js";
import type { I18nText } from "./questions.js";
/** A publicly visible role as `role:<id>`; an item without audience is for everyone (H59). */
/**
 * Sent by clients that read `audiences` as role tags with empty meaning everyone (H59).
 * Installed apps without it are answered in the earlier fixed audiences.
 */
export const ROLE_AUDIENCES_HEADER = "x-hackos-role-audiences";
/** The fixed audiences apps released before role audiences read and send. */
export const LEGACY_SCHEDULE_AUDIENCES = ["participant", "sponsor", "mentor"] as const;
export type LegacyScheduleAudience = (typeof LEGACY_SCHEDULE_AUDIENCES)[number];

export type ScheduleAudience = `role:${number}`;
export const roleAudienceId = (audience: string): number | null =>
  /^role:[1-9][0-9]*$/.test(audience) ? Number(audience.slice(5)) : null;
const LANGUAGES: Language[] = ["es", "gl", "en"];
export interface ScheduleInput {
  title: string;
  description: string | null;
  locationI18n: I18nText;
  type: string | null;
  requiresScan: boolean;
  startsAt: string;
  endsAt: string;
  visibility: "shown" | "hidden";
  publishAt: string | null;
  audiences: ScheduleAudience[];
  contactNote: string | null;
  notes: string | null;
  /** Opt-in attendee Live Activity (#966). */
  liveActivityAudience?: boolean;
  /** Replace-all speakers (order = display order) and linked companies. */
  speakerUserIds?: number[];
  enterpriseIds?: number[];
  /** Speakers without an account, by name (H69). */
  guestSpeakers?: string[];
  /** H68: a company can claim the item. */
  sponsorSlot?: boolean;
  /** H68: shown to companies in the slot agenda as context. */
  sponsorReference?: boolean;
  /** Language `title`/`description` are written in, when it isn't the editor's own (single-language entry). */
  titleLanguage?: Language;
}

export type ScheduleTranslation = { title?: string; description?: string | null };
export type ScheduleTranslations = Partial<Record<Language, ScheduleTranslation>>;

export interface ScheduleFormItem {
  title: string;
  description: string | null;
  primaryLanguage: Language;
  titleI18n?: Partial<Record<Language, string>>;
  descriptionI18n?: Partial<Record<Language, string | null>>;
  location?: string | null;
  locationI18n?: I18nText | null;
  type?: string | null;
  requiresScan?: boolean;
  startsAt: string;
  endsAt: string;
  visibility?: "shown" | "hidden";
  publishAt?: string | null;
  audiences?: ScheduleAudience[];
  liveActivityAudience?: boolean;
  contactNote?: string | null;
  notes?: string | null;
  guestSpeakers?: string[];
  sponsorSlot?: boolean;
  sponsorReference?: boolean;
}
/** A text written before translations existed belongs to `written`, its author's language. */
export function placeToForm(
  text: string | null | undefined,
  translations: I18nText | null | undefined,
  written: Language,
): I18nText {
  return translations ?? { en: "", es: "", gl: "", [written]: text ?? "" };
}
export function scheduleItemToForm(
  item: ScheduleFormItem,
  accountLanguage: Language,
): ScheduleInput {
  const resolved =
    item.primaryLanguage === accountLanguage
      ? { title: item.title, description: item.description }
      : {
          title: item.titleI18n?.[accountLanguage] ?? "",
          description: item.descriptionI18n?.[accountLanguage] ?? null,
        };
  return {
    title: resolved.title,
    description: resolved.description,
    locationI18n: placeToForm(item.location, item.locationI18n, item.primaryLanguage),
    type: item.type ?? "activity",
    requiresScan: item.requiresScan ?? false,
    startsAt: item.startsAt,
    endsAt: item.endsAt,
    visibility: item.visibility ?? "hidden",
    publishAt: item.publishAt ?? null,
    audiences: item.audiences ?? [],
    liveActivityAudience: item.liveActivityAudience ?? false,
    contactNote: item.contactNote ?? null,
    notes: item.notes ?? null,
    ...(item.guestSpeakers ? { guestSpeakers: item.guestSpeakers } : {}),
    ...(item.sponsorSlot === undefined ? {} : { sponsorSlot: item.sponsorSlot }),
    ...(item.sponsorReference === undefined ? {} : { sponsorReference: item.sponsorReference }),
  };
}
export function scheduleItemToTranslations(
  item: ScheduleFormItem,
  accountLanguage: Language,
): ScheduleTranslations {
  const translations: ScheduleTranslations = {};
  for (const language of LANGUAGES) {
    if (language === accountLanguage) continue;
    if (language === item.primaryLanguage) {
      translations[language] = { title: item.title, description: item.description };
      continue;
    }
    const title = item.titleI18n?.[language];
    const description = item.descriptionI18n?.[language];
    if (title !== undefined || description !== undefined) {
      translations[language] = { title, description };
    }
  }
  return translations;
}
export function prepareScheduleSubmission<
  T extends { title: string; description?: string | null; titleLanguage?: Language },
>(
  values: T,
  translations: ScheduleTranslations,
): { values: T; translations: ScheduleTranslations } | null {
  const cleaned: ScheduleTranslations = {};
  for (const language of LANGUAGES) {
    const title = translations[language]?.title?.trim();
    const description = translations[language]?.description?.trim();
    // The API rejects empty strings; a blank field simply isn't sent.
    if (title || description) {
      cleaned[language] = {
        ...(title ? { title } : {}),
        ...(description ? { description } : {}),
      };
    }
  }

  const title = values.title.trim();
  if (title) return { values: { ...values, title }, translations: cleaned };

  const source = LANGUAGES.find((language) => cleaned[language]?.title);
  if (!source) return null;
  const { [source]: promoted, ...rest } = cleaned;
  return {
    values: {
      ...values,
      title: promoted?.title ?? "",
      description: promoted?.description ?? null,
      titleLanguage: source,
    },
    translations: rest,
  };
}
