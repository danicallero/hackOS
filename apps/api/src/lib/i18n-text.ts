import { type I18nText, i18nTextSchema } from "@hackos/shared/questions";

const FALLBACK_ORDER = ["en", "es", "gl"] as const;

export const placeSchema = (maxLength: number) =>
  i18nTextSchema.refine(
    (value) => Object.values(value).every((text) => text.trim().length <= maxLength),
    { message: `Each language is limited to ${maxLength} characters` },
  );

/** H44, H49: a plain text column mirrors the first translation as the fallback text. */
export function mirrorTranslations(value: I18nText): {
  text: string | null;
  translations: I18nText | null;
} {
  const translations = { en: value.en.trim(), es: value.es.trim(), gl: value.gl.trim() };
  const text = FALLBACK_ORDER.map((lang) => translations[lang]).find(Boolean) ?? null;
  return { text, translations: text === null ? null : translations };
}

export interface MirroredText {
  text: string | null;
  translations: I18nText | null;
}

/**
 * H48: a client that only knows the plain text replaces every language, since a leftover
 * translation would send people to the old place.
 */
export function mergeMirroredText(
  current: MirroredText,
  text: string | null | undefined,
  translations: I18nText | null | undefined,
): MirroredText {
  if (translations) return mirrorTranslations(translations);
  const next = text === undefined ? current.text : text;
  return translations === null || next !== current.text
    ? { text: next, translations: null }
    : current;
}
