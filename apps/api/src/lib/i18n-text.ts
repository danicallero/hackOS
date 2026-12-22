import type { I18nText } from "@hackos/shared/questions";

const FALLBACK_ORDER = ["en", "es", "gl"] as const;

/** H44, H49: a plain text column mirrors the first translation as the fallback text. */
export function mirrorTranslations(value: I18nText): {
  text: string | null;
  translations: I18nText | null;
} {
  const translations = { en: value.en.trim(), es: value.es.trim(), gl: value.gl.trim() };
  const text = FALLBACK_ORDER.map((lang) => translations[lang]).find(Boolean) ?? null;
  return { text, translations: text === null ? null : translations };
}
