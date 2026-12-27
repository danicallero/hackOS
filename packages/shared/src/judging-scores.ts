import { type Question, questionSchema } from "./questions.js";

/** H44: who fills in the evaluation of a team. `none` only runs the queue. */
export const SCORING_MODES = ["none", "each_judge", "room_scorer"] as const;
export type ScoringMode = (typeof SCORING_MODES)[number];

export type Answers = Record<string, unknown>;

type NumericQuestion = Extract<Question, { kind: "scale" | "integer" | "float" }>;
export type WeightedQuestion = NumericQuestion & { weight: number; min: number; max: number };

export const isNumericQuestion = (question: Question): question is NumericQuestion =>
  question.kind === "scale" || question.kind === "integer" || question.kind === "float";

export const isWeighted = (question: Question): question is WeightedQuestion =>
  isNumericQuestion(question) &&
  question.weight !== undefined &&
  question.min !== undefined &&
  question.max !== undefined;

export const answered = (value: unknown): boolean =>
  Array.isArray(value)
    ? value.length > 0
    : typeof value === "string"
      ? value.trim() !== ""
      : value !== undefined && value !== null;

const roundTotal = (value: number) => Math.round(value * 100) / 100;

/**
 * H44: out of 100. Null without weights, and while a weighted answer is missing, because a blank
 * must not count as a zero.
 */
export function weightedTotal(questions: Question[], answers: Answers): number | null {
  const weighted = questions.filter(isWeighted);
  const weights = weighted.reduce((sum, question) => sum + question.weight, 0);
  if (weights === 0) return null;
  let total = 0;
  for (const question of weighted) {
    const value = answers[question.key];
    if (typeof value !== "number") return null;
    total += ((value - question.min) / (question.max - question.min)) * question.weight;
  }
  return roundTotal((total / weights) * 100);
}

/** The questions a sheet cannot be complete without. */
export const missingAnswers = (questions: Question[], answers: Answers): Question[] =>
  questions.filter(
    (question) => (question.required || isWeighted(question)) && !answered(answers[question.key]),
  );

/** H36: a sheet with nothing written is never complete, even when nothing is required. */
export const sheetComplete = (
  questions: Question[],
  sheet: { scores: Answers; notes: string | null },
): boolean =>
  missingAnswers(questions, sheet.scores).length === 0 &&
  (answered(sheet.notes) || questions.some((question) => answered(sheet.scores[question.key])));

const mean = (values: number[]) =>
  roundTotal(values.reduce((sum, value) => sum + value, 0) / values.length);

function combinedAnswer(question: Question, values: unknown[]): unknown {
  if (isNumericQuestion(question)) {
    const numbers = values.filter((value) => typeof value === "number");
    return numbers.length > 0 ? mean(numbers) : undefined;
  }
  if (question.kind === "short_text" || question.kind === "long_text") return values.join("\n\n");
  const distinct = [...new Set(values.flat())];
  return distinct.length === 1 && question.kind !== "multi_choice" ? distinct[0] : distinct;
}

/**
 * H36: the team's result over its sheets. Numbers are averaged, texts put together, and choices the
 * judges disagree on listed, so no answer is dropped.
 */
export function teamResult(
  questions: Question[],
  sheets: { scores: Answers; notes: string | null }[],
): { scores: Answers; notes: string | null; total: number | null } {
  const [only] = sheets;
  const scores: Answers = {};
  for (const question of questions) {
    const values = sheets.map((sheet) => sheet.scores[question.key]).filter(answered);
    if (values.length > 0) scores[question.key] = combinedAnswer(question, values);
  }
  const totals = sheets
    .map((sheet) => weightedTotal(questions, sheet.scores))
    .filter((total) => total !== null);
  const notes = sheets.map((sheet) => sheet.notes).filter(answered);
  return {
    scores: sheets.length === 1 && only ? only.scores : scores,
    notes: notes.length > 0 ? notes.join("\n\n") : null,
    total: totals.length > 0 ? mean(totals) : null,
  };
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
