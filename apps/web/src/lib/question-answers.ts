import type { AnswerValue, Question } from "@hackos/shared/questions";
import type { MessageKey } from "@/lib/message-key";

export type Answers = Record<string, AnswerValue>;

/** A number stays unanswered until a judge gives one: no score may be assumed (H36). */
function defaultValue(question: Question): AnswerValue {
  switch (question.kind) {
    case "boolean":
      return false;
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

/** `QuestionField` marks its frame with the question it asks. */
export function focusQuestion(question: Question | undefined) {
  if (!question) return;
  [...document.querySelectorAll<HTMLElement>("[data-question]")]
    .find((frame) => frame.dataset.question === question.key)
    ?.querySelector<HTMLElement>("input, textarea, button, [tabindex='0']")
    ?.focus();
}
