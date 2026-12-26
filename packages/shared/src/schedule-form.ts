import type { Language } from "./locale.js";
import type { I18nText } from "./questions.js";
/**
 * Sent by clients that read `audiences` as role tags with empty meaning everyone (H59).
 * Installed apps without it are answered in the earlier fixed audiences.
 */
export const ROLE_AUDIENCES_HEADER = "x-hackos-role-audiences";
/** The fixed audiences apps released before role audiences read and send. */
export const LEGACY_SCHEDULE_AUDIENCES = ["participant", "sponsor", "mentor"] as const;
export type LegacyScheduleAudience = (typeof LEGACY_SCHEDULE_AUDIENCES)[number];

/** A publicly visible role as `role:<id>`; an item without audience is for everyone (H59). */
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
  /** H50: what `title` and `description` are written in, never left for the API to guess. */
  titleLanguage: Language;
}

export type ScheduleTranslation = { title?: string; description?: string | null };
export type ScheduleTranslations = Partial<Record<Language, ScheduleTranslation>>;
/** As an edit sends them: null removes what the language had. */
export type ScheduleTranslationChanges = Partial<Record<Language, ScheduleTranslation | null>>;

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
export function scheduleItemToForm(item: ScheduleFormItem, language: Language): ScheduleInput {
  const resolved =
    item.primaryLanguage === language
      ? { title: item.title, description: item.description }
      : {
          title: item.titleI18n?.[language] ?? "",
          description: item.descriptionI18n?.[language] ?? null,
        };
  return {
    title: resolved.title,
    description: resolved.description,
    titleLanguage: language,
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
export type SavedScheduleItem = Pick<
  ScheduleFormItem,
  | "title"
  | "description"
  | "primaryLanguage"
  | "titleI18n"
  | "descriptionI18n"
  | "location"
  | "locationI18n"
>;
export type ScheduleTextField = "title" | "location" | "description";

/**
 * H50: the texts of a saved activity as the approval route sees them. A description counts once it
 * is written in the activity's own language.
 */
export function savedScheduleTexts(
  item: SavedScheduleItem,
): { key: ScheduleTextField; values: Record<Language, string> }[] {
  const valuesOf = (read: (language: Language) => string | null | undefined) => ({
    es: read("es") ?? "",
    gl: read("gl") ?? "",
    en: read("en") ?? "",
  });
  const place = placeToForm(item.location, item.locationI18n, item.primaryLanguage);
  const own = (text: string | null, others?: Partial<Record<Language, string | null>>) =>
    valuesOf((language) => (language === item.primaryLanguage ? text : others?.[language]));
  return [
    { key: "title", values: own(item.title, item.titleI18n) },
    ...(item.location
      ? [{ key: "location" as const, values: valuesOf((language) => place[language]) }]
      : []),
    ...(item.description?.trim()
      ? [{ key: "description" as const, values: own(item.description, item.descriptionI18n) }]
      : []),
  ];
}
type WrittenText = { title: string; description?: string | null; titleLanguage: Language };
/** `values` holds the text in `titleLanguage`; `translations`, in the other languages. */
export interface ScheduleFormTexts<T extends WrittenText> {
  values: T;
  translations: ScheduleTranslations;
}

function allTexts({ values, translations }: ScheduleFormTexts<WrittenText>): ScheduleTranslations {
  return {
    ...translations,
    [values.titleLanguage]: { title: values.title, description: values.description },
  };
}

const hasText = (text: ScheduleTranslation | undefined) =>
  Boolean(text?.title?.trim() || text?.description?.trim());

/** H50: languages with a title or a description. */
export const writtenLanguages = (form: ScheduleFormTexts<WrittenText>): Language[] => {
  const texts = allTexts(form);
  return LANGUAGES.filter((language) => hasText(texts[language]));
};

function withTexts<T extends WrittenText>(
  values: T,
  texts: ScheduleTranslations,
  titleLanguage: Language,
): ScheduleFormTexts<T> {
  const { [titleLanguage]: own, ...translations } = texts;
  return {
    values: {
      ...values,
      title: own?.title ?? "",
      description: own?.description ?? (typeof values.description === "string" ? "" : null),
      titleLanguage,
    },
    translations,
  };
}

/** H50: the same texts kept around another language, so an open form never changes its own. */
export function scheduleTextsIn<T extends WrittenText>(
  form: ScheduleFormTexts<T>,
  language: Language,
): ScheduleFormTexts<T> {
  if (form.values.titleLanguage === language) return form;
  const { [form.values.titleLanguage]: own, ...others } = allTexts(form);
  const texts = hasText(own) ? { ...others, [form.values.titleLanguage]: own } : others;
  return withTexts(form.values, texts, language);
}

/** H50: files a text under the language it is really in, trading places with what was there. */
export function moveScheduleText<T extends WrittenText>(
  form: ScheduleFormTexts<T>,
  from: Language,
  to: Language,
): ScheduleFormTexts<T> {
  const { [from]: moved, [to]: replaced, ...rest } = allTexts(form);
  return withTexts(
    form.values,
    { ...rest, [to]: moved, ...(hasText(replaced) ? { [from]: replaced } : {}) },
    form.values.titleLanguage,
  );
}

/**
 * One language with a title is enough (H48, H50): with the form's own blank, the first filled one
 * takes its place. `stored` is what the form opened with, so `changes` can remove what is gone.
 */
export function prepareScheduleSubmission<T extends WrittenText>(
  values: T,
  translations: ScheduleTranslations,
  stored?: ScheduleFormTexts<WrittenText>,
): {
  values: T;
  translations: ScheduleTranslations;
  changes: ScheduleTranslationChanges;
} | null {
  const texts = allTexts({ values, translations });
  const cleaned: ScheduleTranslations = {};
  for (const language of LANGUAGES) {
    const title = texts[language]?.title?.trim();
    const description = texts[language]?.description?.trim();
    // The API rejects empty strings; a blank field simply isn't sent.
    if (title || description) {
      cleaned[language] = {
        ...(title ? { title } : {}),
        ...(description ? { description } : {}),
      };
    }
  }

  const isOwn = Boolean(cleaned[values.titleLanguage]?.title);
  const source = isOwn
    ? values.titleLanguage
    : LANGUAGES.find((language) => cleaned[language]?.title);
  if (!source) return null;
  const { [source]: promoted, ...others } = cleaned;
  const rest: ScheduleTranslations = others;
  const removed = (stored ? writtenLanguages(stored) : []).filter(
    (language) => language !== source && !rest[language],
  );
  return {
    values: isOwn
      ? { ...values, title: promoted?.title ?? "" }
      : {
          ...values,
          title: promoted?.title ?? "",
          description: promoted?.description ?? null,
          titleLanguage: source,
        },
    translations: rest,
    changes: { ...rest, ...Object.fromEntries(removed.map((language) => [language, null])) },
  };
}
