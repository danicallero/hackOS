"use client";

import { Alert, AlertAction } from "@/components/ui/alert";
import { useLocale } from "@/lib/i18n";
import type { ReviewEdit } from "@/lib/review-draft";

const DESCRIPTION = {
  changed: "evaluationConflictDescription",
  failed: "couldNotSaveReview",
} as const;

/** H36: neither version wins until the judge says which. */
export function ReviewConflictAlert({
  problem,
  team,
  disabled,
  onDiscard,
  onKeep,
}: {
  /** `failed`: nothing newer is known, the save itself was refused. */
  problem: keyof typeof DESCRIPTION;
  /** Outside the evaluation's own form. */
  team?: string;
  disabled?: boolean;
  onDiscard: () => void;
  onKeep: () => void;
}) {
  const { t } = useLocale();
  return (
    <Alert
      variant="destructive"
      title={team}
      action={
        <>
          <AlertAction disabled={disabled} onClick={onDiscard}>
            {t(team ? "discardMyEvaluation" : "loadLatestEvaluation")}
          </AlertAction>
          <AlertAction disabled={disabled} onClick={onKeep}>
            {t("keepMyEvaluation")}
          </AlertAction>
        </>
      }
    >
      {t(DESCRIPTION[problem])}
    </Alert>
  );
}

/** The form no longer asks for them; a text stays readable so it can be moved elsewhere. */
export function DroppedAnswersAlert({
  answers,
  onDismiss,
}: {
  answers: ReviewEdit[];
  onDismiss: () => void;
}) {
  const { t } = useLocale();
  const texts = answers.filter((edit) => edit.text).map((edit) => String(edit.value));
  return (
    <Alert variant="warning" onDismiss={onDismiss}>
      {t("evaluationAnswersDropped")}
      {texts.map((answer) => (
        <blockquote key={answer} className="whitespace-pre-wrap">
          {answer}
        </blockquote>
      ))}
    </Alert>
  );
}
