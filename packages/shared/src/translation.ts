import { CAPABILITIES, type Capability } from "@hackos/shared/capabilities";
import { z } from "zod";
import type { Language } from "./locale.js";

/** H50: Spanish first because it is the closest pivot for Galician. */
export const TRANSLATION_SOURCE_ORDER = ["es", "gl", "en"] as const satisfies readonly Language[];

export type LocalizedValues = Record<Language, string>;

export const CONTENT_TYPES = [
  "announcement",
  "application",
  "certificate_type",
  "challenge",
  "enterprise",
  "event",
  "food_intolerance",
  "onboarding",
  "project_form",
  "room",
  "rsvp",
  "schedule",
  "sponsor_activity",
  "sponsor_faq",
  "sponsor_page",
] as const;
export type ContentType = (typeof CONTENT_TYPES)[number];

/** H8: any of them edits that content in its own screen, so it also reviews its translations. */
export const CONTENT_CAPABILITIES: Record<ContentType, readonly Capability[]> = {
  announcement: [CAPABILITIES.ANNOUNCEMENTS_MANAGE],
  application: [CAPABILITIES.APPLICATIONS_MANAGE],
  certificate_type: [CAPABILITIES.PRESENCE_MANAGE],
  challenge: [
    CAPABILITIES.CHALLENGES_MANAGE,
    CAPABILITIES.SPONSORS_MANAGE,
    CAPABILITIES.QUEUE_ADMIN,
  ],
  enterprise: [CAPABILITIES.SPONSORS_MANAGE],
  event: [CAPABILITIES.EVENT_MANAGE],
  food_intolerance: [CAPABILITIES.INTOLERANCES_MANAGE],
  onboarding: [CAPABILITIES.EVENT_MANAGE],
  project_form: [CAPABILITIES.PROJECTS_EDIT],
  room: [CAPABILITIES.QUEUE_ADMIN],
  rsvp: [CAPABILITIES.SCHEDULE_MANAGE],
  schedule: [CAPABILITIES.SCHEDULE_MANAGE],
  sponsor_activity: [CAPABILITIES.SPONSORS_MANAGE],
  sponsor_faq: [CAPABILITIES.SPONSORS_MANAGE],
  sponsor_page: [CAPABILITIES.SPONSORS_MANAGE],
};
/** Singletons without an edition of their own: they only describe the current one. */
export const CURRENT_EDITION_CONTENT: readonly ContentType[] = [
  "certificate_type",
  "event",
  "onboarding",
  "sponsor_faq",
];

export const TRANSLATION_CAPABILITIES: Capability[] = [
  ...new Set(Object.values(CONTENT_CAPABILITIES).flat()),
];

const language = z.enum(TRANSLATION_SOURCE_ORDER);
const text = z.string().max(20_000);

export const translateRequestSchema = z
  .object({
    texts: z
      .array(
        z
          .object({
            key: z.string().min(1).max(300),
            values: z.object({ es: text, gl: text, en: text }),
            /** The provider detects the language when the form only assumes it. */
            detectSource: z.boolean().optional(),
            /** The language to translate from, when the writer has just changed it. */
            source: language.optional(),
            /** Languages to translate again although they already have text. */
            retranslate: z.array(language).max(3).optional(),
          })
          .strict(),
      )
      .min(1)
      .max(1000),
  })
  .strict();
export type TranslateRequest = z.infer<typeof translateRequestSchema>;
export type TranslatableText = TranslateRequest["texts"][number];

export interface TextTranslation {
  key: string;
  source: Language | null;
  missing: Language[];
  outdated: Language[];
  suggestions: Partial<Record<Language, string>>;
}

export const reviewedPairSchema = z
  .object({
    source: language,
    sourceText: text.min(1),
    target: language,
    targetText: text.min(1),
  })
  .strict()
  .refine((pair) => pair.source !== pair.target, { message: "source and target must differ" });
export type ReviewedPair = z.infer<typeof reviewedPairSchema>;

export const reviewedPairsSchema = z
  .object({ pairs: z.array(reviewedPairSchema).min(1).max(1000) })
  .strict();

export const approveTranslationsSchema = z
  .object({
    type: z.enum(CONTENT_TYPES),
    id: z.string().min(1).max(100),
    changes: z
      .array(
        z
          .object({
            field: z.string().min(1).max(300),
            source: language,
            sourceText: text.min(1),
            target: language,
            /** What the reviewer saw; a different stored text is a conflict. */
            previousText: text,
            targetText: text.min(1),
          })
          .strict(),
      )
      .min(1)
      .max(1000),
  })
  .strict();
export type ApproveTranslations = z.infer<typeof approveTranslationsSchema>;
export type TranslationChange = ApproveTranslations["changes"][number];

export interface ContentText {
  field: string;
  values: LocalizedValues;
  source: Language | null;
  missing: Language[];
  outdated: Language[];
}

export interface TranslatableContent {
  type: ContentType;
  id: string;
  label: string;
  /** The provider detects the language: the author's account language was only assumed. */
  detectSource: boolean;
  /** A language is saved whole, so approving one text approves its siblings. */
  completeLanguages: boolean;
  texts: ContentText[];
}

export const emptyLocalizedValues = (): LocalizedValues => ({ es: "", gl: "", en: "" });

export function filledLanguages(values: Partial<Record<Language, string | null>>): Language[] {
  return TRANSLATION_SOURCE_ORDER.filter((item) => Boolean(values[item]?.trim()));
}

/** A text nobody has written yet lacks nothing. */
export function missingLanguages(values: Partial<Record<Language, string | null>>): Language[] {
  const written = filledLanguages(values);
  return written.length === 0
    ? []
    : TRANSLATION_SOURCE_ORDER.filter((item) => !written.includes(item));
}

/** Text typed since a form opened or since its last approved translation. */
export interface TextEdit {
  key: string;
  language: Language;
  from: string;
  to: string;
}

/** The latest edit goes last; typing the first text back is no edit at all. */
export function recordEdit(edits: readonly TextEdit[], edit: TextEdit): TextEdit[] {
  const isSame = (item: TextEdit) => item.key === edit.key && item.language === edit.language;
  const known = edits.find((item) => isSame(item) && item.to === edit.from);
  const from = known?.from ?? edit.from;
  const others = edits.filter((item) => !isSame(item));
  return from === edit.to ? others : [...others, { ...edit, from }];
}

/** Oldest first. An edit whose text is no longer in the form belongs to another record. */
export const editedLanguages = (
  edits: readonly TextEdit[],
  key: string,
  values: LocalizedValues,
): Language[] =>
  edits
    .filter((edit) => edit.key === key && edit.to === values[edit.language] && edit.to.trim())
    .map((edit) => edit.language);

/**
 * What to ask for when someone translates one text: blank languages always, and written ones when
 * the edited text left them behind or when nothing is blank. Two languages typed by hand are kept.
 */
export function translationPlan(
  values: LocalizedValues,
  edited: readonly Language[],
): Pick<TranslatableText, "source" | "retranslate"> {
  const source = edited.at(-1);
  const written = filledLanguages(values);
  const behind = source ? written.filter((item) => !edited.includes(item)) : [];
  const isComplete = written.length === TRANSLATION_SOURCE_ORDER.length;
  const retranslate =
    behind.length > 0 || !isComplete ? behind : written.filter((item) => item !== source);
  return { source, retranslate };
}

/**
 * What to ask for when someone translates a whole record: a complete text nobody touched only gets
 * a new version when no other text needs one.
 */
export function translateAllPlan<T extends { values: LocalizedValues }>(
  texts: readonly T[],
  editedOf: (text: T) => readonly Language[],
): (T & Pick<TranslatableText, "source" | "retranslate">)[] {
  const needsWork = (text: T) =>
    missingLanguages(text.values).length > 0 || editedOf(text).length > 0;
  const isAnyPending = texts.some(needsWork);
  return texts.map((text) =>
    isAnyPending && !needsWork(text)
      ? { ...text }
      : { ...text, ...translationPlan(text.values, editedOf(text)) },
  );
}

type KeyedText = Pick<TranslatableText, "key" | "values">;

const MAX_POSTPONED_RECORDS = 50;

/** A text without letters, such as the room "2.4", reads the same in every language. */
export const lacksTranslation = ({ values }: Pick<KeyedText, "values">): boolean =>
  missingLanguages(values).length > 0 &&
  TRANSLATION_SOURCE_ORDER.some((item) => /\p{L}/u.test(values[item]));

const missingTexts = (texts: readonly KeyedText[]): string[] =>
  texts
    .filter(lacksTranslation)
    .map(({ key, values }) =>
      JSON.stringify([key, ...TRANSLATION_SOURCE_ORDER.map((item) => values[item].trim())]),
    );

function readPostponed(stored: string | null): [string, string[]][] {
  try {
    const parsed: unknown = JSON.parse(stored ?? "[]");
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

/** Whether a saved record lacks a translation that nobody has left for later yet. */
export function shouldOfferTranslations(
  stored: string | null,
  record: string,
  texts: readonly KeyedText[],
): boolean {
  const postponed = readPostponed(stored).find(([id]) => id === record)?.[1] ?? [];
  return missingTexts(texts).some((text) => !postponed.includes(text));
}

/** The next value of `stored`, so the same texts are not offered again until they change. */
export function postponeTranslations(
  stored: string | null,
  record: string,
  texts: readonly KeyedText[],
): string {
  const others = readPostponed(stored).filter(([id]) => id !== record);
  return JSON.stringify([...others, [record, missingTexts(texts)]].slice(-MAX_POSTPONED_RECORDS));
}

function isLocalizedNode(node: object): boolean {
  const entries = Object.entries(node);
  return (
    entries.length > 0 &&
    entries.every(
      ([key, value]) =>
        (TRANSLATION_SOURCE_ORDER as readonly string[]).includes(key) &&
        (value === null || typeof value === "string"),
    )
  );
}

export interface LocalizedNode {
  field: string;
  values: LocalizedValues;
}

/** Every `{es, gl, en}` text inside a JSON value; `field` is its slash-separated path. */
export function collectLocalizedTexts(root: unknown, path: string[] = []): LocalizedNode[] {
  if (root === null || typeof root !== "object") return [];
  if (!Array.isArray(root) && isLocalizedNode(root)) {
    const values = emptyLocalizedValues();
    for (const item of TRANSLATION_SOURCE_ORDER)
      values[item] = (root as Partial<Record<Language, string | null>>)[item] ?? "";
    return [{ field: path.join("/"), values }];
  }
  return Object.entries(root).flatMap(([key, value]) =>
    collectLocalizedTexts(value, [...path, key]),
  );
}

/** Returns a copy of `root` with one language of one text replaced. */
export function withLocalizedText<T>(root: T, field: string, target: Language, value: string): T {
  const [head, ...rest] = field === "" ? [target] : [...field.split("/"), target];
  const replace = (node: unknown, key: string, remaining: string[]): unknown => {
    if (
      node === null ||
      typeof node !== "object" ||
      (remaining.length > 0 && !Object.hasOwn(node, key))
    )
      throw new Error(`No localized text at ${field}`);
    const [next, ...others] = remaining;
    const child =
      next === undefined ? value : replace((node as Record<string, unknown>)[key], next, others);
    if (Array.isArray(node))
      return node.map((item, index) => (String(index) === key ? child : item));
    return { ...node, [key]: child };
  };
  return replace(root, head as string, rest) as T;
}

type RequestedText = Pick<TranslatableText, "key" | "values" | "source">;

/** `/api/translations/suggest` takes 30 a minute, and a form can hold hundreds of texts. */
const MAX_REQUESTS_PER_REVIEW = 6;

const isSameRequest = (kept: RequestedText, text: RequestedText) =>
  kept.source === text.source &&
  TRANSLATION_SOURCE_ORDER.every((language) => kept.values[language] === text.values[language]);

/**
 * What a form was offered, with the writer's corrections, so reopening a review closed by mistake
 * neither asks the provider again nor loses them. A text that changed is asked for again.
 */
export class TranslationDrafts {
  private readonly kept = new Map<string, { text: RequestedText; translation: TextTranslation }>();

  async load<T extends RequestedText>(
    texts: readonly T[],
    suggest: (texts: T[]) => Promise<TextTranslation[]>,
  ): Promise<TextTranslation[]> {
    const changed = texts.filter((text) => {
      const kept = this.kept.get(text.key);
      return !kept || !isSameRequest(kept.text, text);
    });
    if (changed.length > 0) {
      const translations = await suggest(changed);
      for (const text of changed) {
        const translation = translations.find((item) => item.key === text.key);
        if (translation) this.kept.set(text.key, { text, translation });
      }
    }
    return texts.flatMap((text) => this.kept.get(text.key)?.translation ?? []);
  }

  /** Separate requests, so a failure does not take away the texts that did arrive. */
  async loadEach<T extends RequestedText>(
    texts: readonly T[],
    suggest: (texts: T[]) => Promise<TextTranslation[]>,
  ): Promise<{ translations: TextTranslation[]; error: unknown }> {
    const size = Math.max(1, Math.ceil(texts.length / MAX_REQUESTS_PER_REVIEW));
    const groups = Array.from({ length: Math.ceil(texts.length / size) }, (_, index) =>
      texts.slice(index * size, (index + 1) * size),
    );
    const results = await Promise.allSettled(groups.map((group) => this.load(group, suggest)));
    return {
      translations: results.flatMap((result) =>
        result.status === "fulfilled" ? result.value : [],
      ),
      error: results.find((result) => result.status === "rejected")?.reason ?? null,
    };
  }

  write(key: string, language: Language, draft: string): void {
    const kept = this.kept.get(key);
    if (!kept) return;
    const { translation } = kept;
    const suggestions = { ...translation.suggestions, [language]: draft };
    this.kept.set(key, { ...kept, translation: { ...translation, suggestions } });
  }

  /** Returns the texts with nothing left to approve. */
  approve(approved: readonly { key: string; target: Language; text: string }[]): string[] {
    for (const { key, target, text } of approved) {
      this.write(key, target, text);
      const kept = this.kept.get(key);
      if (!kept) continue;
      this.kept.set(key, {
        text: { ...kept.text, values: { ...kept.text.values, [target]: text } },
        translation: {
          ...kept.translation,
          outdated: kept.translation.outdated.filter((language) => language !== target),
        },
      });
    }
    return [...new Set(approved.map((item) => item.key))].filter((key) => !this.isPending(key));
  }

  private isPending(key: string): boolean {
    const kept = this.kept.get(key);
    if (!kept) return false;
    const { suggestions, outdated } = kept.translation;
    return TRANSLATION_SOURCE_ORDER.some((language) => {
      const draft = (suggestions[language] ?? "").trim();
      return (
        draft !== "" && (draft !== kept.text.values[language].trim() || outdated.includes(language))
      );
    });
  }
}
