import type { Language } from "@hackos/shared/locale";
import { TRANSLATION_SOURCE_ORDER } from "@hackos/shared/translation";
import { assertTranslationAvailable } from "./provider/index.js";
import { translateWhole } from "./service.js";

/**
 * H50: the per-form translate routes of released mobile apps, which choose the languages
 * themselves. Current clients use `/api/translations/suggest`.
 */
export async function translateFieldsForReleasedApps<K extends string>(
  fields: Record<K, string>,
  source: Language,
  targets: Language[],
  detectSource = false,
): Promise<Partial<Record<Language, Record<K, string>>>> {
  assertTranslationAvailable();
  const keys = Object.keys(fields) as K[];
  const result: Partial<Record<Language, Record<K, string>>> = {};
  for (const target of targets) {
    // The assumed language may be wrong, so an app asking for it still gets it translated.
    const from =
      detectSource && target === source
        ? TRANSLATION_SOURCE_ORDER.find((item) => item !== target)
        : source;
    if (!from || from === target) continue;
    const translated = await translateWhole(
      keys.map((key) => fields[key]),
      from,
      target,
      detectSource,
    );
    result[target] = Object.fromEntries(
      keys.map((key, index) => [key, translated[index]]),
    ) as Record<K, string>;
  }
  return result;
}
