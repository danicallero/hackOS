"use client";

// H36, H44

import { answered, isWeighted } from "@hackos/shared/judging-scores";
import type { AnswerValue, Question } from "@hackos/shared/questions";
import { useId, useState } from "react";
import { EvaluationsTable } from "@/components/common/evaluations-table";
import { QuestionField } from "@/components/common/question-field";
import { Alert, AlertAction } from "@/components/ui/alert";
import { Hint } from "@/components/ui/hint";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { usePersistedState } from "@/hooks/use-persisted-state";
import { answerText } from "@/lib/attempt-review";
import { textForDisplay } from "@/lib/challenges";
import { useLocale } from "@/lib/i18n";
import type { AnswerProblem, Answers } from "@/lib/question-answers";
import type { AttemptReview, PeerEvaluation } from "@/lib/queue";
import { cn } from "@/lib/utils";
import { judgeName } from "./helpers";
import { JUDGING_ANCHORS, judgingAnchor } from "./judging-anchors";
import { takesKeys, useScoreKeys } from "./use-score-keys";

/** The part of the total each weighted question decides, whatever the weights add up to. */
function shareOf(question: Question, questions: Question[]): number | null {
  if (!isWeighted(question)) return null;
  const all = questions.filter(isWeighted).reduce((sum, { weight }) => sum + weight, 0);
  return Math.round((question.weight / all) * 100);
}

export function EvaluationSheet({
  questions,
  scores,
  notes,
  problems,
  missing,
  disabled,
  keys = false,
  onScore,
  onNotes,
}: {
  questions: Question[];
  scores: Answers;
  notes: string;
  problems: Map<string, AnswerProblem>;
  /** Pointed out once the team has finished. */
  missing?: Set<string>;
  disabled: boolean;
  /** Scores with the number keys. */
  keys?: boolean;
  onScore: (question: Question, value: AnswerValue) => void;
  onNotes: (value: string) => void;
}) {
  const { t } = useLocale();
  const id = useId();
  const enabled = keys && !disabled;
  const [learnt, setLearnt] = usePersistedState("hackos.judging.score-keys", false, {
    storage: "local",
  });
  useScoreKeys({ enabled, questions, scores, onScore, onUsed: () => setLearnt(true) });
  const hinted = enabled && !learnt && questions.some((question) => takesKeys(question));
  // H44: a form without questions is a blank page. With them, notes are only there if someone wrote
  // some before each judge had their own private ones.
  const blankPage = questions.length === 0;
  const [showsNotes] = useState(blankPage || answered(notes));
  return (
    <div className={cn("flex flex-col", blankPage && "min-h-0 flex-1")}>
      {questions.length > 0 && (
        <div {...judgingAnchor(JUDGING_ANCHORS.criteria)} className="min-w-0">
          {questions.map((question) => {
            const problem = problems.get(question.key);
            const share = shareOf(question, questions);
            return (
              <QuestionField
                key={question.key}
                question={question}
                framed={false}
                value={scores[question.key]}
                disabled={disabled}
                aside={
                  missing?.has(question.key) ? (
                    <span className="text-warning font-medium">{t("answerMissing")}</span>
                  ) : share === null ? undefined : (
                    t("shareOfTotal", { share })
                  )
                }
                error={problem?.message ? t(problem.message, problem.values) : undefined}
                onChange={(value) => onScore(question, value)}
              />
            );
          })}
          {hinted && (
            <Hint className="pb-3 max-lg:hidden pointer-coarse:hidden">
              {t("judgingScoreKeys")}
            </Hint>
          )}
        </div>
      )}
      {showsNotes && (
        <div
          {...judgingAnchor(JUDGING_ANCHORS.notes)}
          className={cn("flex min-w-0 flex-col gap-2 py-2", blankPage && "flex-1")}
        >
          <Label htmlFor={id} className={cn(blankPage && "sr-only")}>
            {t(blankPage ? "scoring" : "notesLabel")}
          </Label>
          <Textarea
            id={id}
            value={notes}
            disabled={disabled}
            className={cn(blankPage ? "min-h-48 flex-1" : "min-h-28")}
            onChange={(event) => onNotes(event.target.value)}
          />
        </div>
      )}
    </div>
  );
}

/** H36: written while the team speaks, and read by nobody else. */
export function PrivateNotes({
  value,
  onChange,
  disabled = false,
}: {
  value: string;
  onChange: (value: string) => void;
  disabled?: boolean;
}) {
  const { t } = useLocale();
  return (
    <Textarea
      {...judgingAnchor(JUDGING_ANCHORS.privateNotes)}
      aria-label={t("privateNotesLabel")}
      placeholder={t("judgingPrivateNotesPlaceholder")}
      value={value}
      disabled={disabled}
      className="min-h-48 flex-1 resize-none text-base"
      onChange={(event) => onChange(event.target.value)}
    />
  );
}

/** What the room's scorer writes, as it is saved. */
export function WatchedSheet({
  questions,
  review,
  onTakeOver,
  takingOver,
}: {
  questions: Question[];
  review: AttemptReview;
  onTakeOver?: () => void;
  takingOver: boolean;
}) {
  const { t, language } = useLocale();
  return (
    <>
      <Alert
        action={
          onTakeOver && (
            <AlertAction loading={takingOver} onClick={onTakeOver}>
              {t("takeOverScoring")}
            </AlertAction>
          )
        }
      >
        {t("judgeIsScoring", { judge: judgeName(review.scorer, t) })}
      </Alert>
      <dl className="divide-border divide-y">
        {questions.map((question) => (
          <div key={question.key} className="flex items-baseline justify-between gap-4 py-3">
            <dt className="type-label">{textForDisplay(question.label, language)}</dt>
            <dd className="min-w-0 text-right whitespace-pre-wrap tabular-nums wrap-anywhere">
              {answerText(question, review.scores[question.key], t, language) ?? (
                <span className="text-muted-foreground">{t("columnUnanswered")}</span>
              )}
            </dd>
          </div>
        ))}
        {review.notes && (
          <div className="space-y-1 py-3">
            <dt className="type-label">{t("notesLabel")}</dt>
            <dd className="text-sm whitespace-pre-wrap wrap-anywhere">{review.notes}</dd>
          </div>
        )}
      </dl>
    </>
  );
}

export function PeerEvaluations({
  peers,
  questions,
  ownComplete,
}: {
  peers: PeerEvaluation[];
  questions: Question[];
  ownComplete: boolean;
}) {
  const { t } = useLocale();
  if (peers.length === 0) return null;
  const readable = peers.flatMap((peer, index) =>
    peer.answers
      ? [{ key: peer.judge_id ?? -index, name: judgeName(peer, t), ...peer.answers }]
      : [],
  );
  const others = peers.filter((peer) => !peer.answers);
  return (
    <section className="space-y-3 border-t pt-4">
      <h3 className="type-label">{t("otherJudges")}</h3>
      {readable.length > 0 && <EvaluationsTable questions={questions} evaluations={readable} />}
      {others.length > 0 && (
        <ul className="space-y-1 text-sm">
          {others.map((peer) => (
            <li key={peer.judge_id} className="flex justify-between gap-4">
              {judgeName(peer, t)}
              <span className="text-muted-foreground">
                {t(peer.complete ? "evaluationComplete" : "evaluationUnfinished")}
              </span>
            </li>
          ))}
        </ul>
      )}
      {!ownComplete && peers.some((peer) => peer.complete) && (
        <Hint>{t("peersHiddenUntilFinished")}</Hint>
      )}
    </section>
  );
}
