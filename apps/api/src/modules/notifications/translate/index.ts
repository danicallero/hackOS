import type { Language } from "@hackos/shared/locale";
import { config } from "../../../config.js";
import { ServiceUnavailableError } from "../../../lib/errors.js";
import type { AnnouncementTranslation } from "../announcements-service.js";
import { translateViaGoogle } from "./google.js";
import { translateViaLibreTranslate } from "./libretranslate.js";

/**
 * H50: translation is optional, so callers must keep working with manual entry and this reports
 * availability instead of throwing on import.
 */
export function isTranslationAvailable(): boolean {
  return config.TRANSLATE_PROVIDER === "libretranslate"
    ? Boolean(config.LIBRETRANSLATE_URL)
    : Boolean(config.GOOGLE_TRANSLATE_API_KEY);
}

/** H50 */
export type { Language };

/** Explicit so a provider code mismatch is not assumed away. */
const LANGUAGE_CODES: Record<Language, string> = { es: "es", gl: "gl", en: "en" };

/**
 * `source` is normally "auto": staff type primary content in any language. Throws
 * ServiceUnavailableError when the provider lacks credentials.
 */
export async function translateFields<K extends string>(
  fields: Record<K, string>,
  source: Language | "auto",
  targets: Language[],
): Promise<Partial<Record<Language, Record<K, string>>>> {
  if (!isTranslationAvailable()) {
    throw new ServiceUnavailableError("Automatic translation is not configured on this deployment");
  }
  const keys = Object.keys(fields) as K[];
  const result: Partial<Record<Language, Record<K, string>>> = {};
  for (const target of targets) {
    if (target === source) continue;
    const texts = keys.map((key) => fields[key]);
    const targetCode = LANGUAGE_CODES[target];
    const sourceCode = source === "auto" ? "auto" : LANGUAGE_CODES[source];
    const translated =
      config.TRANSLATE_PROVIDER === "libretranslate"
        ? await translateViaLibreTranslate(
            texts,
            targetCode,
            sourceCode,
            config.LIBRETRANSLATE_URL as string,
            config.LIBRETRANSLATE_API_KEY,
          )
        : await translateViaGoogle(
            texts,
            targetCode,
            sourceCode,
            config.GOOGLE_TRANSLATE_API_KEY as string,
          );
    if (translated.length < keys.length) {
      throw new ServiceUnavailableError(
        `${config.TRANSLATE_PROVIDER} returned an unexpected response`,
      );
    }
    const entry = {} as Record<K, string>;
    keys.forEach((key, i) => {
      entry[key] = translated[i] as string;
    });
    result[target] = entry;
  }
  return result;
}

/** `source` only excludes the already filled language; the provider always auto-detects. */
export async function translateAnnouncementContent(
  content: AnnouncementTranslation,
  source: Language,
  targets: Language[],
): Promise<Partial<Record<Language, AnnouncementTranslation>>> {
  return translateFields(
    content,
    "auto",
    targets.filter((target) => target !== source),
  );
}
