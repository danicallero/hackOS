"use client";

// H36, H46

import { missingAnswers } from "@hackos/shared/judging-scores";
import type { Question } from "@hackos/shared/questions";
import { PencilSimpleIcon } from "@phosphor-icons/react/dist/csr/PencilSimple";
import { useState } from "react";
import { EvaluationSheet } from "@/app/(app)/judging/evaluation-sheet";
import { EmptyState } from "@/components/common/empty-state";
import { type EvaluationColumn, EvaluationsTable } from "@/components/common/evaluations-table";
import { PageSection } from "@/components/common/page-section";
import { SidePanelEditor } from "@/components/common/side-panel-editor";
import { SubmitButton } from "@/components/common/submit-button";
import { Button } from "@/components/ui/button";
import { IconButton } from "@/components/ui/icon-button";
import { apiErrorText } from "@/lib/api-error-text";
import { useLocale } from "@/lib/i18n";
import {
  type Answers,
  answerHasValue,
  answerProblems,
  focusQuestion,
  normalizeAnswers,
} from "@/lib/question-answers";
import { type ReviewDetail, saveReviewFromOverview } from "@/lib/queue";
import { useSessionContext } from "@/lib/session";
import { toast } from "@/lib/toast";

type Sheet = ReviewDetail["sheets"][number];

/** Every judge's evaluation beside the team's result. Each can be corrected on its own. */
export function EvaluationSection({
  detail,
  onSaved,
}: {
  detail: ReviewDetail;
  onSaved: () => Promise<void>;
}) {
  const { t } = useLocale();
  const { me } = useSessionContext();
  const [editing, setEditing] = useState<Sheet | "new" | null>(null);
  const { review, sheets, scoring } = detail;
  const questions = detail.challenge.criteria;
  const nameOf = (sheet: Sheet) =>
    sheet.shared ? t("reviewSharedSheet") : (sheet.judge?.name ?? t("judgeFallback"));
  const canAdd =
    scoring === "room_scorer"
      ? sheets.length === 0
      : scoring === "each_judge" && !sheets.some((sheet) => sheet.judge?.id === me?.id);

  const columns: EvaluationColumn[] = sheets.map((sheet) => ({
    key: sheet.id,
    name: sheet.complete ? nameOf(sheet) : `${nameOf(sheet)} (${t("evaluationUnfinished")})`,
    scores: sheet.scores,
    notes: sheet.notes,
    total: sheet.total,
    action: (
      <IconButton
        variant="ghost"
        size="icon-xs"
        label={t("correctEvaluationOf", { judge: nameOf(sheet) })}
        onClick={() => setEditing(sheet)}
      >
        <PencilSimpleIcon aria-hidden="true" />
      </IconButton>
    ),
  }));
  if (sheets.length > 1)
    columns.unshift({
      key: "result",
      name: t("reviewResult"),
      scores: review.scores,
      notes: null,
      total: review.total,
    });

  return (
    <PageSection
      prominent
      title={t("evaluationPanelTitle")}
      action={
        canAdd && (
          <Button variant="outline" onClick={() => setEditing("new")}>
            {t("addMyEvaluation")}
          </Button>
        )
      }
    >
      {sheets.length === 0 ? (
        <EmptyState art="list" inline title={t("challengeReviewNotStarted")} />
      ) : (
        <EvaluationsTable questions={questions} evaluations={columns} />
      )}
      {editing && (
        <CorrectionPanel
          key={editing === "new" ? "new" : editing.id}
          entryId={detail.entryId}
          questions={questions}
          sheet={editing === "new" ? null : editing}
          title={
            editing === "new"
              ? t("addMyEvaluation")
              : t("correctEvaluationOf", { judge: nameOf(editing) })
          }
          onClose={() => setEditing(null)}
          onSaved={onSaved}
        />
      )}
    </PageSection>
  );
}

function CorrectionPanel({
  entryId,
  questions,
  sheet,
  title,
  onClose,
  onSaved,
}: {
  entryId: number;
  questions: Question[];
  sheet: Sheet | null;
  title: string;
  onClose: () => void;
  onSaved: () => Promise<void>;
}) {
  const { t } = useLocale();
  const [saved] = useState(() => normalizeAnswers(questions, sheet?.scores));
  const [scores, setScores] = useState<Answers>(saved);
  const [notes, setNotes] = useState(sheet?.notes ?? "");
  const [saving, setSaving] = useState(false);
  const changed = questions.filter(
    ({ key }) => JSON.stringify(scores[key]) !== JSON.stringify(saved[key]),
  );
  const notesChanged = notes !== (sheet?.notes ?? "");
  const dirty = changed.length > 0 || notesChanged;
  const problems = answerProblems(questions, scores);

  async function save() {
    const wrong =
      questions.find(({ key }) => problems.has(key)) ??
      // A finished evaluation does not go back to unfinished by accident.
      (sheet?.complete ? missingAnswers(questions, scores)[0] : undefined);
    if (wrong) {
      focusQuestion(wrong);
      return;
    }
    setSaving(true);
    try {
      await saveReviewFromOverview(entryId, {
        ...(sheet && { sheetId: sheet.id }),
        ...(notesChanged && { notes }),
        ...(changed.length > 0 && {
          scores: Object.fromEntries(
            changed.map(({ key }) => [key, answerHasValue(scores[key]) ? scores[key] : null]),
          ),
        }),
      });
      toast.success(t("evaluationUpdated"), { compactTitle: t("saveReview") });
      await onSaved();
      onClose();
    } catch (err) {
      toast.error(apiErrorText(err, t, t("couldNotSaveReview")), {
        compactTitle: t("saveReview"),
      });
    } finally {
      setSaving(false);
    }
  }

  return (
    <SidePanelEditor
      open
      pending={saving}
      dirty={dirty}
      onOpenChange={(open) => !open && onClose()}
      icon={PencilSimpleIcon}
      title={title}
      footer={
        <SubmitButton pending={saving} disabled={!dirty} onClick={() => void save()}>
          {t("saveChanges")}
        </SubmitButton>
      }
    >
      <div className="space-y-(--space-within-section)">
        <EvaluationSheet
          questions={questions}
          scores={scores}
          notes={notes}
          problems={problems}
          disabled={saving}
          onScore={(question, value) =>
            setScores((current) => ({ ...current, [question.key]: value }))
          }
          onNotes={setNotes}
        />
      </div>
    </SidePanelEditor>
  );
}
