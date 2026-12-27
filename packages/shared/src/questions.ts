import { z } from "zod";

/**
 * Questions are keyed by `question.key`. `required` is enforced only on submit;
 * drafts stay lenient (see `validateAnswers`). H44.
 */

export const QUESTION_KINDS = [
  "scale",
  "integer",
  "float",
  "boolean",
  "single_choice",
  "multi_choice",
  "short_text",
  "long_text",
] as const;
export type QuestionKind = (typeof QUESTION_KINDS)[number];

export const i18nTextSchema = z.object({
  en: z.string(),
  es: z.string(),
  gl: z.string(),
});
export type I18nText = z.infer<typeof i18nTextSchema>;

export const questionOptionSchema = z.object({
  value: z
    .string()
    .min(1)
    .regex(/^[a-zA-Z0-9_.-]+$/, "option value must be alphanumeric/._-"),
  label: i18nTextSchema,
});

const baseShape = {
  key: z
    .string()
    .min(1)
    .regex(/^[a-zA-Z0-9_.-]+$/, "question key must be alphanumeric/._-"),
  label: i18nTextSchema,
  description: i18nTextSchema.optional(),
  required: z.boolean().default(false),
};

/** H44: its part of the total. Only the proportion between weights matters. */
const weight = z.number().positive().max(1000).optional();

export const questionSchema = z.discriminatedUnion("kind", [
  z.object({
    ...baseShape,
    kind: z.literal("scale"),
    min: z.number().int().default(0),
    max: z.number().int().default(10),
    weight,
  }),
  z.object({
    ...baseShape,
    kind: z.literal("integer"),
    min: z.number().int().optional(),
    max: z.number().int().optional(),
    weight,
  }),
  z.object({
    ...baseShape,
    kind: z.literal("float"),
    min: z.number().optional(),
    max: z.number().optional(),
    weight,
  }),
  z.object({ ...baseShape, kind: z.literal("boolean") }),
  z.object({
    ...baseShape,
    kind: z.literal("single_choice"),
    options: z.array(questionOptionSchema).min(1),
  }),
  z.object({
    ...baseShape,
    kind: z.literal("multi_choice"),
    options: z.array(questionOptionSchema).min(1),
  }),
  z.object({
    ...baseShape,
    kind: z.literal("short_text"),
    maxLength: z.number().int().positive().default(280),
  }),
  z.object({
    ...baseShape,
    kind: z.literal("long_text"),
    maxLength: z.number().int().positive().default(5000),
  }),
]);
export type Question = z.infer<typeof questionSchema>;

export const questionnaireSchema = z.array(questionSchema).superRefine((questions, ctx) => {
  const seen = new Set<string>();
  questions.forEach((q, i) => {
    if (seen.has(q.key)) {
      ctx.addIssue({
        code: "custom",
        message: `duplicate question key "${q.key}"`,
        path: [i, "key"],
      });
    }
    seen.add(q.key);
    if (
      (q.kind === "scale" || q.kind === "integer" || q.kind === "float") &&
      q.max != null &&
      q.min != null &&
      q.max <= q.min
    ) {
      ctx.addIssue({
        code: "custom",
        message: "max must be greater than min",
        path: [i, "max"],
      });
    }
    if (
      (q.kind === "integer" || q.kind === "float") &&
      q.weight !== undefined &&
      (q.min === undefined || q.max === undefined)
    ) {
      ctx.addIssue({
        code: "custom",
        message: "a weighted question needs a minimum and a maximum",
        path: [i, "weight"],
      });
    }
  });
});
export type Questionnaire = z.infer<typeof questionnaireSchema>;

/**
 * Headline numeric score for a panel ("nota"): the first question in author
 * order whose kind carries a plain number, rather than a reserved key name —
 * sponsors author their own panel (H44) and forcing a fixed key like "nota"
 * would be a silent footgun for existing/typo'd panels. Used by the reviews
 * overview and by the project-detail evaluation badge so both derive the same
 * value the same way.
 */
export function firstNumericQuestionKey(questions: Question[]): string | null {
  const numeric = questions.find(
    (q) => q.kind === "scale" || q.kind === "integer" || q.kind === "float",
  );
  return numeric?.key ?? null;
}

export type AnswerValue = number | boolean | string | string[];
export interface AnswerError {
  key: string;
  message: string;
}

const isBlank = (v: unknown): boolean =>
  v === undefined || v === null || v === "" || (Array.isArray(v) && v.length === 0);

/**
 * Validate a set of answers against a questionnaire. Pure — no I/O — so it is
 * reused by the judging submit path and by tests.
 *
 * - Unknown keys always error (defends against panel drift).
 * - Provided answers are type/range-checked for their kind.
 * - `required` is enforced only when `requireAll` is set (i.e. at submit).
 */
export function validateAnswers(
  questions: Question[],
  answers: Record<string, unknown>,
  opts: { requireAll?: boolean } = {},
): AnswerError[] {
  const errors: AnswerError[] = [];
  const byKey = new Map(questions.map((q) => [q.key, q]));

  for (const key of Object.keys(answers)) {
    if (!byKey.has(key)) errors.push({ key, message: `unknown question "${key}"` });
  }

  for (const q of questions) {
    const v = answers[q.key];
    if (isBlank(v)) {
      if (opts.requireAll && q.required) errors.push({ key: q.key, message: "required" });
      continue;
    }
    switch (q.kind) {
      case "scale":
        if (typeof v !== "number" || !Number.isInteger(v) || v < q.min || v > q.max)
          errors.push({ key: q.key, message: `must be an integer between ${q.min} and ${q.max}` });
        break;
      case "integer":
        if (
          typeof v !== "number" ||
          !Number.isInteger(v) ||
          (q.min != null && v < q.min) ||
          (q.max != null && v > q.max)
        )
          errors.push({ key: q.key, message: "must be an integer within the configured range" });
        break;
      case "float":
        if (
          typeof v !== "number" ||
          !Number.isFinite(v) ||
          (q.min != null && v < q.min) ||
          (q.max != null && v > q.max)
        )
          errors.push({ key: q.key, message: "must be a number within the configured range" });
        break;
      case "boolean":
        if (typeof v !== "boolean") errors.push({ key: q.key, message: "must be a boolean" });
        break;
      case "single_choice": {
        const allowed = new Set(q.options.map((o) => o.value));
        if (typeof v !== "string" || !allowed.has(v))
          errors.push({ key: q.key, message: "must be one of the options" });
        break;
      }
      case "multi_choice": {
        const allowed = new Set(q.options.map((o) => o.value));
        if (!Array.isArray(v) || !v.every((x) => typeof x === "string" && allowed.has(x)))
          errors.push({ key: q.key, message: "must be a subset of the options" });
        break;
      }
      case "short_text":
      case "long_text":
        if (typeof v !== "string" || v.length > q.maxLength)
          errors.push({ key: q.key, message: `must be text up to ${q.maxLength} characters` });
        break;
    }
  }
  return errors;
}

/** H44: weights may change once teams are evaluated; nothing else of the form may. */
export function onlyWeightsDiffer(before: unknown, after: unknown): boolean {
  if (!Array.isArray(before) || !Array.isArray(after)) return false;
  // A form saved before a setting existed lacks the default its next save adds.
  const withDefaults = (question: unknown) => questionSchema.safeParse(question).data ?? question;
  const bare = (questions: unknown[]) =>
    JSON.stringify(
      questions.map((question) =>
        Object.entries({ ...(withDefaults(question) as Question), weight: undefined }).sort(
          ([a], [b]) => a.localeCompare(b),
        ),
      ),
      (_key, value) =>
        value && typeof value === "object" && !Array.isArray(value)
          ? Object.fromEntries(Object.entries(value).sort(([a], [b]) => a.localeCompare(b)))
          : value,
    );
  return bare(before) === bare(after);
}
