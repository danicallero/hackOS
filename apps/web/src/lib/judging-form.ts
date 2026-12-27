// H44

import { isNumericQuestion, isWeighted, type ScoringMode } from "@hackos/shared/judging-scores";
import type { Question } from "@hackos/shared/questions";
import { EMPTY_I18N } from "@/lib/i18n-text";

export interface JudgingForm {
  questions: Question[];
  scoring: ScoringMode;
}

export type JudgingFormKind = "queue" | "notes" | "sheet" | "weighted";
export type CriterionType = "score" | "boolean" | "choice" | "text";

/** `chosen` tells apart what the form alone cannot: a sheet still empty, or weights not given yet. */
export function judgingFormKind(
  { questions, scoring }: JudgingForm,
  chosen: JudgingFormKind | null,
): JudgingFormKind {
  if (scoring === "none") return "queue";
  if (questions.some((question) => isWeighted(question))) return "weighted";
  if (chosen === "weighted" || chosen === "sheet") return chosen;
  return questions.length > 0 ? "sheet" : "notes";
}

export function criterionType(question: Question): CriterionType {
  if (isNumericQuestion(question)) return "score";
  if (question.kind === "boolean") return "boolean";
  if (question.kind === "single_choice" || question.kind === "multi_choice") return "choice";
  return "text";
}

/** Saved answers point at the key, so it never changes and nobody sees it. */
function freeKey(questions: Question[]): string {
  const used = new Set(questions.map((question) => question.key));
  let number = questions.length + 1;
  while (used.has(`criterion_${number}`)) number += 1;
  return `criterion_${number}`;
}

export function newOption(options: { value: string }[]) {
  const used = new Set(options.map((option) => option.value));
  let number = options.length + 1;
  while (used.has(`option_${number}`)) number += 1;
  return { value: `option_${number}`, label: { ...EMPTY_I18N } };
}

export function newCriterion(questions: Question[]): Question {
  return {
    key: freeKey(questions),
    kind: "scale",
    label: { ...EMPTY_I18N },
    required: true,
    min: 0,
    max: 10,
  };
}

export const copyOfCriterion = (question: Question, questions: Question[]): Question => ({
  ...question,
  key: freeKey(questions),
});

export function withType(question: Question, type: CriterionType): Question {
  if (criterionType(question) === type) return question;
  const { key, label, description, required } = question;
  const base = { key, label, description, required };
  switch (type) {
    case "score":
      return { ...base, kind: "scale", min: 0, max: 10 };
    case "boolean":
      return { ...base, kind: "boolean" };
    case "choice":
      return {
        ...base,
        kind: "single_choice",
        options: [newOption([]), newOption([{ value: "" }])],
      };
    case "text":
      return { ...base, required: false, kind: "long_text", maxLength: 5000 };
  }
}

export interface ScoreRange {
  min?: number;
  max?: number;
  decimals: boolean;
}

export function scoreRange(question: Question): ScoreRange | null {
  if (!isNumericQuestion(question)) return null;
  return { min: question.min, max: question.max, decimals: question.kind === "float" };
}

export function withRange(question: Question, { min, max, decimals }: ScoreRange): Question {
  if (!isNumericQuestion(question)) return question;
  const { key, label, description, required, weight } = question;
  const base = { key, label, description, required, weight };
  if (decimals) return { ...base, kind: "float", min, max };
  const whole = (value?: number) => (value === undefined ? undefined : Math.round(value));
  const [low, high] = [whole(min), whole(max)];
  return low !== undefined && high !== undefined
    ? { ...base, kind: "scale", min: low, max: high }
    : { ...base, kind: "integer", min: low, max: high };
}

export const withWeight = (question: Question, weight: number | undefined): Question =>
  isNumericQuestion(question) ? { ...question, weight } : question;

export const withoutWeights = (questions: Question[]): Question[] =>
  questions.map((question) => withWeight(question, undefined));

/** Equal parts of 100, which the first ones round up to. */
export function withEqualWeights(questions: Question[]): Question[] {
  const scores = questions.filter(isRanged).length;
  let index = 0;
  return questions.map((question) => {
    if (!isRanged(question)) return question;
    const extra = index < 100 % scores ? 1 : 0;
    index += 1;
    return withWeight(question, Math.floor(100 / scores) + extra);
  });
}

/** A part of its range is what a weight multiplies, so without both ends there is none. */
export const isRanged = (question: Question): boolean =>
  isNumericQuestion(question) && question.min !== undefined && question.max !== undefined;

export const weightSum = (questions: Question[]): number =>
  questions.filter(isWeighted).reduce((sum, question) => sum + question.weight, 0);
