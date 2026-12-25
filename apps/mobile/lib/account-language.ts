import type { Language } from "@hackos/shared/locale";
import { apiFetch } from "./api";
import { applyLanguageToSystem } from "./system-language";

/** H7 */
export async function saveAccountLanguage(language: Language): Promise<void> {
  await apiFetch("/api/me", {
    method: "PATCH",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ language }),
  });
  applyLanguageToSystem(language);
}
