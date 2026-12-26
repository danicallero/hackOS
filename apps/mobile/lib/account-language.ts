import type { Language } from "@hackos/shared/locale";
import { apiFetch } from "./api";
import { jsonBody } from "./json-body";
import { applyLanguageToSystem } from "./system-language";

/** H7 */
export async function saveAccountLanguage(language: Language): Promise<void> {
  await apiFetch("/api/me", {
    method: "PATCH",
    ...jsonBody({ language }),
  });
  applyLanguageToSystem(language);
}
