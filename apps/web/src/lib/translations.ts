import type { Language } from "@hackos/shared/locale";
import {
  type ApproveTranslations,
  type ContentType,
  collectLocalizedTexts,
  editedLanguages,
  filledLanguages,
  type LocalizedValues,
  type ReviewedPair,
  recordEdit,
  type TextEdit,
  type TextTranslation,
  type TranslatableContent,
  type TranslatableText,
  withLocalizedText,
} from "@hackos/shared/translation";
import { useState } from "react";
import { useServerResource } from "@/hooks/use-server-resource";
import { api } from "@/lib/api";
import type { MessageKey, Translate } from "@/lib/i18n";

/** H50 */
export const translationsApi = {
  availability: (signal?: AbortSignal) =>
    api.get<{ available: boolean }>("/api/translations/availability", { signal }),
  suggest: (texts: TranslatableText[]) =>
    api.post<{ texts: TextTranslation[] }>("/api/translations/suggest", { texts }),
  reviewed: (pairs: ReviewedPair[]) =>
    api.post<{ recorded: number }>("/api/translations/reviewed", { pairs }),
  content: (signal?: AbortSignal) =>
    api.get<{ items: TranslatableContent[] }>("/api/translations/content", { signal }),
  approve: (body: ApproveTranslations) =>
    api.post<{ approved: number }>("/api/translations/approve", body),
};

/** False until a provider is confirmed: a deployment may have none. */
export function useTranslationAvailable(): boolean {
  const { data } = useServerResource(["translations", "availability"], (signal) =>
    translationsApi.availability(signal),
  );
  return data?.available === true;
}

/** One multilingual text of a form or record, as the review panel shows it. */
export interface ReviewText {
  key: string;
  label: string;
  values: LocalizedValues;
  detectSource?: boolean;
  source?: Language;
  retranslate?: Language[];
}

export interface TextEdits {
  mark: (key: string, language: Language, from: string, to: string) => void;
  of: (text: ReviewText) => Language[];
  clear: (keys: string[]) => void;
}

/** What the writer changed in a form, so its translation starts from there. */
export function useTextEdits(): TextEdits {
  const [edits, setEdits] = useState<TextEdit[]>([]);
  return {
    mark: (key, language, from, to) =>
      setEdits((current) => recordEdit(current, { key, language, from, to })),
    of: (text) => editedLanguages(edits, text.key, text.values),
    clear: (keys) => setEdits((current) => current.filter((edit) => !keys.includes(edit.key))),
  };
}

export interface ReviewedText {
  key: string;
  source: Language;
  sourceText: string;
  target: Language;
  previousText: string;
  text: string;
}

export const canTranslateTexts = (texts: readonly ReviewText[]) =>
  texts.some((text) => filledLanguages(text.values).length > 0);

const FIELD_LABELS: Record<string, MessageKey> = {
  body: "translationFieldBody",
  criteria: "publicCriteria",
  description: "descriptionLabel",
  heading: "titleLabel",
  help_text: "descriptionLabel",
  label: "labelField",
  message: "onboardingWelcomeMessage",
  name: "name",
  placeholder: "placeholderTextLabel",
  tagline: "taglineLabel",
  title: "titleLabel",
};

/** The label of a slash-separated path such as `template/3/options/0/label`. */
export function contentFieldLabel(field: string): MessageKey {
  const parts = field.split("/");
  if (parts.at(-1) === "label" && parts.at(-3) === "options") return "optionApplicantLabel";
  return FIELD_LABELS[parts.at(-1) ?? ""] ?? "labelField";
}

/** Every multilingual text inside a form's value. */
export const reviewTextsOf = (content: object, t: Translate): ReviewText[] =>
  collectLocalizedTexts(content).map(({ field, values }) => ({
    key: field,
    label: t(contentFieldLabel(field)),
    values,
  }));

/** Texts removed from the form while the panel was open are left out. */
export function applyReviewedTexts<T extends object>(content: T, approved: ReviewedText[]): T {
  const fields = new Set(collectLocalizedTexts(content).map((text) => text.field));
  return approved
    .filter((item) => fields.has(item.key))
    .reduce((next, item) => withLocalizedText(next, item.key, item.target, item.text), content);
}

export const CONTENT_TYPE_LABELS: Record<ContentType, MessageKey> = {
  announcement: "translationTypeAnnouncement",
  application: "translationTypeApplication",
  certificate_type: "translationTypeCertificate",
  challenge: "translationTypeChallenge",
  enterprise: "translationTypeEnterprise",
  event: "translationTypeEvent",
  food_intolerance: "translationTypeIntolerance",
  onboarding: "translationTypeOnboarding",
  project_form: "projectFormTitle",
  rsvp: "translationTypeRsvp",
  schedule: "translationTypeSchedule",
  sponsor_activity: "translationTypeSponsorActivity",
  sponsor_faq: "companyFaqTitle",
  sponsor_page: "translationTypeSponsorPage",
};
