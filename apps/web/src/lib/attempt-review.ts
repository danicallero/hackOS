/**
 * Rules shared by the judging panel (H36) and the reviews overview (H46). Autosave,
 * conflicts and presence stay in the panel: the overview is single-editor.
 */

import type { Question } from "@hackos/shared/questions";
import { textForDisplay } from "@/lib/challenges";
import type { Translate } from "@/lib/i18n";
import { type Answers, answerHasValue } from "@/lib/question-answers";
import type { Language } from "@/lib/types";

/**
 * Mirrors the API's submit rule (`validateAnswers(…, requireAll)`). `0` is a valid
 * scale answer, so emptiness is never decided by falsiness.
 */
export function requiredUnanswered(panel: Question[], answers: Answers): number {
  return unanswered(panel, answers).filter((question) => question.required).length;
}

/** H36: optional criteria included. */
export function unanswered(panel: Question[], answers: Answers): Question[] {
  return panel.filter((question) => !answerHasValue(answers[question.key]));
}

/**
 * Stored as `scores.<question key>`, `notes` or `status`; raw keys must not reach
 * the UI, including for removed questions.
 */
export function changedFieldLabel(
  field: string,
  panel: Question[],
  t: Translate,
  language: Language,
): string {
  if (field === "notes") return t("notesLabel");
  if (field === "status") return t("evaluationStateLabel");
  const key = field.startsWith("scores.") ? field.slice("scores.".length) : field;
  const question = panel.find((candidate) => candidate.key === key);
  return question ? textForDisplay(question.label, language) : t("scoring");
}
