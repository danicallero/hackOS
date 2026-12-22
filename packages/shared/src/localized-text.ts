import type { Language } from "./locale.js";
import type { I18nText } from "./questions.js";

/** H50: preferred translation, English, then authored text; whitespace is absent. */
export function resolveLocalizedText(
  canonical: string | null,
  translations: Partial<Record<Language, string | null>> | undefined,
  primaryLanguage: Language,
  language: Language,
): string | null {
  const fallbackLanguage = language === primaryLanguage || language === "en" ? undefined : "en";
  return (
    [
      language === primaryLanguage ? undefined : translations?.[language],
      fallbackLanguage ? translations?.[fallbackLanguage] : undefined,
      canonical,
    ].find((value) => typeof value === "string" && value.trim().length > 0) ?? null
  );
}

/**
 * H48, H50: `text` mirrors the first written language, so it is the answer for any language left
 * blank and for clients that predate the translations.
 */
export function resolveMirroredText<T extends string | null | undefined>(
  text: T,
  translations: Partial<I18nText> | null | undefined,
  language: Language,
): T | string {
  return translations?.[language]?.trim() || text;
}

export interface LocalizedPlace {
  location?: string | null;
  locationI18n?: I18nText | null;
}

export function resolveLocation(item: LocalizedPlace, language: Language): string | null {
  return resolveMirroredText(item.location, item.locationI18n, language) ?? null;
}

export interface LocalizedRoom {
  name: string;
  location?: string | null;
  name_i18n?: I18nText | null;
  location_i18n?: I18nText | null;
}

/** H29, H38 */
export function resolveRoom<T extends LocalizedRoom>(
  room: T,
  language: Language,
): T & { name: string; location: string | null } {
  return {
    ...room,
    name: resolveMirroredText(room.name, room.name_i18n, language),
    location: resolveMirroredText(room.location, room.location_i18n, language) ?? null,
  };
}

export function resolveScheduleText(
  item: {
    title: string;
    description: string | null;
    primaryLanguage: Language;
    titleI18n?: Partial<Record<Language, string>>;
    descriptionI18n?: Partial<Record<Language, string | null>>;
  } & LocalizedPlace,
  language: Language,
): { title: string; description: string | null; location: string | null } {
  return {
    location: resolveLocation(item, language),
    title:
      resolveLocalizedText(item.title, item.titleI18n, item.primaryLanguage, language) ??
      item.title,
    description: resolveLocalizedText(
      item.description,
      item.descriptionI18n,
      item.primaryLanguage,
      language,
    ),
  };
}
export function resolveActivityText(
  item: {
    name: string;
    primaryLanguage: Language;
    nameI18n: Partial<Record<Language, string>>;
  },
  language: Language,
): string {
  return (
    resolveLocalizedText(item.name, item.nameI18n, item.primaryLanguage, language) ?? item.name
  );
}
