/** For `vi.mock("@/lib/i18n", () => import("@/test/i18n-keys-mock"))`: a text is its key and its values. */
const t = (key: string, values: Record<string, string | number> = {}) =>
  [key, ...Object.values(values)].join(" ");

export const LANGS = ["es", "gl", "en"];
export const languageName = (language: string) => language.toUpperCase();
export const useLocale = () => ({ t, language: "en" });
