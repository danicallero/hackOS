import type { Language } from "@hackos/shared/locale";
import type { LocalizedValues, ReviewedPair, TextTranslation } from "@hackos/shared/translation";
import { apiFetch } from "@/lib/api";

/** H50: one multilingual text of a form, as the review sheet shows it. */
export interface ReviewText {
  key: string;
  label: string;
  values: LocalizedValues;
  /** The provider detects the language when the form only assumes it. */
  detectSource?: boolean;
}

export interface ReviewedText {
  key: string;
  target: Language;
  text: string;
}

const post = <T>(path: string, body: unknown) =>
  apiFetch<T>(path, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  });

/** False when the deployment has no translation provider: hide the action. */
export async function fetchTranslationAvailability(): Promise<boolean> {
  return (await apiFetch<{ available: boolean }>("/api/translations/availability")).available;
}

export async function suggestTranslations(texts: ReviewText[]): Promise<TextTranslation[]> {
  const body = texts.map(({ key, values, detectSource }) => ({ key, values, detectSource }));
  return (await post<{ texts: TextTranslation[] }>("/api/translations/suggest", { texts: body }))
    .texts;
}

export const recordReviewed = (pairs: ReviewedPair[]) =>
  post<{ recorded: number }>("/api/translations/reviewed", { pairs });
