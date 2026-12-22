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
  rsvp: [CAPABILITIES.SCHEDULE_MANAGE],
  schedule: [CAPABILITIES.SCHEDULE_MANAGE],
  sponsor_activity: [CAPABILITIES.SPONSORS_MANAGE],
  sponsor_faq: [CAPABILITIES.SPONSORS_MANAGE],
  sponsor_page: [CAPABILITIES.SPONSORS_MANAGE],
};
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
            /** Languages to translate again although they already have text. */
            retranslate: z.array(language).max(2).optional(),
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
