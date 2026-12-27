"use client";

// H36, H44

import { isWeighted } from "@hackos/shared/judging-scores";
import type { AnswerValue, Question } from "@hackos/shared/questions";
import { useId } from "react";
import { EvaluationsTable } from "@/components/common/evaluations-table";
import { QuestionField } from "@/components/common/question-field";
import { Alert, AlertAction } from "@/components/ui/alert";
import { Hint } from "@/components/ui/hint";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { answerText } from "@/lib/attempt-review";
import { textForDisplay } from "@/lib/challenges";
import { useLocale } from "@/lib/i18n";
import type { AnswerProblem, Answers } from "@/lib/question-answers";
import type { AttemptReview, PeerEvaluation } from "@/lib/queue";
import { cn } from "@/lib/utils";
import { judgeName } from "./helpers";
import { JUDGING_ANCHORS, judgingAnchor } from "./judging-anchors";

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
  disabled,
  onScore,
  onNotes,
}: {
  questions: Question[];
  scores: Answers;
  notes: string;
  problems: Map<string, AnswerProblem>;
  disabled: boolean;
  onScore: (question: Question, value: AnswerValue) => void;
  onNotes: (value: string) => void;
}) {
  const { t } = useLocale();
  const id = useId();
  return (
    <>
      {questions.length > 0 && (
        <div {...judgingAnchor(JUDGING_ANCHORS.criteria)} className="divide-border divide-y">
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
                aside={share === null ? undefined : t("shareOfTotal", { share })}
                error={problem?.message ? t(problem.message, problem.values) : undefined}
                onChange={(value) => onScore(question, value)}
              />
            );
          })}
        </div>
      )}
      <div className="space-y-2" {...judgingAnchor(JUDGING_ANCHORS.notes)}>
        <Label htmlFor={id}>{t("notesLabel")}</Label>
        <Textarea
          id={id}
          value={notes}
          disabled={disabled}
          className={cn(questions.length === 0 && "min-h-64")}
          onChange={(event) => onNotes(event.target.value)}
        />
      </div>
    </>
  );
}

/** What the room's scorer writes, as it is saved. */
export function WatchedSheet({
  questions,
  review,
  privateNotes,
  onPrivateNotes,
  onTakeOver,
  takingOver,
}: {
  questions: Question[];
  review: AttemptReview;
  privateNotes: string;
  onPrivateNotes: (value: string) => void;
  onTakeOver?: () => void;
  takingOver: boolean;
}) {
  const { t, language } = useLocale();
  const id = useId();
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
      <div className="space-y-2">
        <Label htmlFor={id}>{t("privateNotesLabel")}</Label>
        <Textarea
          id={id}
          value={privateNotes}
          onChange={(event) => onPrivateNotes(event.target.value)}
        />
      </div>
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
