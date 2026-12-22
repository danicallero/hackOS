import type { Language } from "@hackos/shared/locale";
import {
  editedLanguages,
  type LocalizedValues,
  type ReviewedPair,
  recordEdit,
  type TextEdit,
  type TextTranslation,
  TranslationDrafts,
  translationPlan,
} from "@hackos/shared/translation";
import { useState } from "react";
import { apiFetch } from "@/lib/api";

/** H50: one multilingual text of a form, as the review sheet shows it. */
export interface ReviewText {
  key: string;
  label: string;
  values: LocalizedValues;
  /** The provider detects the language when the form only assumes it. */
  detectSource?: boolean;
  source?: Language;
  retranslate?: Language[];
}

/** What the writer changed in a form, so its translation starts from there. */
export function useTextEdits() {
  const [edits, setEdits] = useState<TextEdit[]>([]);
  const [drafts] = useState(() => new TranslationDrafts());
  const languagesOf = (text: ReviewText) => editedLanguages(edits, text.key, text.values);
  return {
    drafts,
    mark: (key: string, language: Language, from: string, to: string) =>
      setEdits((current) => recordEdit(current, { key, language, from, to })),
    isEdited: (text: ReviewText) => languagesOf(text).length > 0,
    plan: (texts: ReviewText[]): ReviewText[] =>
      texts.map((text) => ({ ...text, ...translationPlan(text.values, languagesOf(text)) })),
    /** A text keeps its translate button until all its languages are approved. */
    approved: (texts: ReviewedText[]) => {
      const settled = drafts.approve(texts);
      setEdits((current) => current.filter((edit) => !settled.includes(edit.key)));
    },
  };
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
  const body = texts.map(({ label: _label, ...text }) => text);
  return (await post<{ texts: TextTranslation[] }>("/api/translations/suggest", { texts: body }))
    .texts;
}

export const recordReviewed = (pairs: ReviewedPair[]) =>
  post<{ recorded: number }>("/api/translations/reviewed", { pairs });
