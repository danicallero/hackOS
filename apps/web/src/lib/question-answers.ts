import type { AnswerValue, Question } from "@hackos/shared/questions";
import type { MessageKey } from "@/lib/message-key";

export type Answers = Record<string, AnswerValue>;

/** Unanswered until a judge answers: neither a score nor a No may be assumed (H36). */
function defaultValue(question: Question): AnswerValue {
  switch (question.kind) {
    case "multi_choice":
      return [];
    default:
      return "";
  }
}

export function answerHasValue(value: AnswerValue | undefined): boolean {
  if (value === undefined || value === null || value === "") return false;
  if (Array.isArray(value)) return value.length > 0;
  return true;
}

export function normalizeAnswers(
  panel: Question[],
  raw: Record<string, unknown> | undefined,
): Answers {
  const next: Answers = {};
  for (const q of panel) {
    const current = raw?.[q.key];
    if (current === undefined || current === null) {
      next[q.key] = defaultValue(q);
      continue;
    }
    if (q.kind === "multi_choice") next[q.key] = Array.isArray(current) ? current.map(String) : [];
    else if (q.kind === "boolean") next[q.key] = Boolean(current);
    else if (q.kind === "scale" || q.kind === "integer" || q.kind === "float")
      next[q.key] = current === "" ? "" : Number(current);
    else next[q.key] = String(current);
  }
  return next;
}

/** How to fix a required question left without an answer. */
export function missingAnswerKey(question: Question): MessageKey {
  switch (question.kind) {
    case "scale":
      return "missingScore";
    case "integer":
    case "float":
      return "missingNumber";
    case "single_choice":
    case "boolean":
      return "missingOption";
    case "multi_choice":
      return "missingOptions";
    default:
      return "missingText";
  }
}

export function answersTooLong(panel: Question[], answers: Answers): Question[] {
  return panel.filter((question) => {
    const value = answers[question.key];
    return (
      question.kind === "long_text" &&
      typeof value === "string" &&
      value.length > question.maxLength
    );
  });
}

export interface AnswerProblem {
  /** Null where the field already says it. */
  message: MessageKey | null;
  values: Record<string, number>;
}

function answerProblem(question: Question, value: AnswerValue | undefined): AnswerProblem | null {
  if (question.kind === "long_text" || question.kind === "short_text") {
    if (typeof value !== "string" || value.length <= question.maxLength) return null;
    return { message: null, values: {} };
  }
  if (question.kind !== "scale" && question.kind !== "integer" && question.kind !== "float")
    return null;
  if (typeof value !== "number") return null;
  const { min, max } = question;
  if ((min !== undefined && value < min) || (max !== undefined && value > max)) {
    if (min !== undefined && max !== undefined)
      return { message: "numberBetween", values: { min, max } };
    return min !== undefined
      ? { message: "numberAtLeast", values: { min } }
      : { message: "numberAtMost", values: { max: max as number } };
  }
  return question.kind !== "float" && !Number.isInteger(value)
    ? { message: "numberWhole", values: {} }
    : null;
}

/** Answers the API would refuse, by question. */
export function answerProblems(panel: Question[], answers: Answers): Map<string, AnswerProblem> {
  return new Map(
    panel.flatMap((question) => {
      const problem = answerProblem(question, answers[question.key]);
      return problem ? [[question.key, problem] as const] : [];
    }),
  );
}

/** `QuestionField` marks its frame with the question it asks. */
export function focusQuestion(question: Question | undefined) {
  if (!question) return;
  [...document.querySelectorAll<HTMLElement>("[data-question]")]
    .find((frame) => frame.dataset.question === question.key)
    ?.querySelector<HTMLElement>("input, textarea, button, [tabindex='0']")
    ?.focus();
}
