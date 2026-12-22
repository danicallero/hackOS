/** Single source of truth so no surface drifts onto its own locale list (H7). */
export const LANGUAGES = {
  EN: "en",
  ES: "es",
  GL: "gl",
} as const;

export type Language = (typeof LANGUAGES)[keyof typeof LANGUAGES];

export const LANGS: Language[] = Object.values(LANGUAGES);

export function isLanguage(value: unknown): value is Language {
  return typeof value === "string" && (LANGS as string[]).includes(value);
}
