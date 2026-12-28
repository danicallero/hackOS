import { answered } from "@hackos/shared/judging-scores";
import type { Question } from "@hackos/shared/questions";
import { textForDisplay } from "@/lib/challenges";
import type { Translate } from "@/lib/i18n";
import type { Language } from "@/lib/types";

/** Null without an answer. A list holds the different choices of several judges. */
export function answerText(
  question: Question,
  value: unknown,
  t: Translate,
  language: Language,
): string | null {
  if (!answered(value)) return null;
  const one = (item: unknown): string => {
    if (typeof item === "boolean") return t(item ? "yesLabel" : "noLabel");
    if (question.kind !== "single_choice" && question.kind !== "multi_choice") return String(item);
    const option = question.options.find((candidate) => candidate.value === item);
    return option ? textForDisplay(option.label, language) : String(item);
  };
  return Array.isArray(value) ? value.map(one).join(", ") : one(value);
}
