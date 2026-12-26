"use client";

// H46, H29: visibility is scoped server-side like the overview list.

import { CAPABILITIES } from "@hackos/shared/capabilities";
import { resolveRoom } from "@hackos/shared/localized-text";
import { PaperPlaneTiltIcon } from "@phosphor-icons/react/dist/csr/PaperPlaneTilt";
import { UsersIcon } from "@phosphor-icons/react/dist/csr/Users";
import { useParams } from "next/navigation";
import { useCallback, useEffect, useMemo, useState } from "react";
import {
  DroppedAnswersAlert,
  ReviewConflictAlert,
} from "@/app/(app)/judging/review-conflict-alert";
import { useReviewEdits } from "@/app/(app)/judging/use-review-edits";
import { ActionGroup } from "@/components/common/action-group";
import { BackLink } from "@/components/common/back-link";
import { CharacterCount, overLimit } from "@/components/common/character-count";
import { EmptyState } from "@/components/common/empty-state";
import { Modal } from "@/components/common/modal";
import { PageHeader } from "@/components/common/page-header";
import { PageLayout } from "@/components/common/page-layout";
import { PageSection } from "@/components/common/page-section";
import { PageState } from "@/components/common/page-state";
import { QuestionField } from "@/components/common/question-field";
import { QueueStatusBadge } from "@/components/common/queue-status-badge";
import { ReviewStatusBadge } from "@/components/common/review-status-badge";
import { SkeletonRecord } from "@/components/common/skeletons";
import { ProjectDescriptionLinks } from "@/components/projects/project-description-links";
import { Button } from "@/components/ui/button";
import { FieldError } from "@/components/ui/field-error";
import { Label } from "@/components/ui/label";
import { LinkButton } from "@/components/ui/link-button";
import { Textarea } from "@/components/ui/textarea";
import { useUnsavedChangesGuard } from "@/hooks/use-unsaved-changes-guard";
import { apiErrorText } from "@/lib/api-error-text";
import { changedFieldLabel, requiredUnanswered, unanswered } from "@/lib/attempt-review";
import { textForDisplay } from "@/lib/challenges";
import { formatEventDate } from "@/lib/datetime";
import { useLocale } from "@/lib/i18n";
import { projectsTitle } from "@/lib/nav";
import {
  type Answers,
  answerHasValue,
  answersTooLong,
  focusQuestion,
  missingAnswerKey,
  normalizeAnswers,
} from "@/lib/question-answers";

import {
  getReviewDetail,
  messageReviewTeam,
  type ReviewDetail,
  saveReviewFromOverview,
} from "@/lib/queue";
import {
  type ReviewConflict,
  type ReviewEdit,
  reconcileReviewEdits,
  reviewPatch,
  unsentAnswers,
} from "@/lib/review-draft";
import { useSessionContext } from "@/lib/session";
import { toast } from "@/lib/toast";

/** The API refuses a longer message. */
const MESSAGE_MAX = 1000;

export default function ReviewDetailPage() {
  const params = useParams<{ entryId: string }>();
  const entryId = Number(params.entryId);
  const { t, language } = useLocale();
  const { can, canAny } = useSessionContext();
  const canMessage = can(CAPABILITIES.NOTIFICATIONS_SEND);

  const [detail, setDetail] = useState<ReviewDetail | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<unknown>(null);
  const [answers, setAnswers] = useState<Answers>({});
  const [notes, setNotes] = useState("");
  const {
    actions: edits,
    dirty,
    pendingRef,
    serverRef,
  } = useReviewEdits(entryId, detail?.project.name ?? "");
  const [conflict, setConflict] = useState<ReviewConflict | null>(null);
  const [dropped, setDropped] = useState<ReviewEdit[] | null>(null);
  const [saving, setSaving] = useState<"draft" | "submit" | null>(null);
  const [submitChecked, setSubmitChecked] = useState(false);
  const [messageMissing, setMessageMissing] = useState(false);
  const [messageOpen, setMessageOpen] = useState(false);
  const [message, setMessage] = useState("");
  const [sending, setSending] = useState(false);

  // Only the first load shows a spinner, so a reload after saving keeps the form and scroll.
  const load = useCallback(
    async (initial = true) => {
      if (!Number.isFinite(entryId)) return;
      if (initial) setLoading(true);
      setLoadError(null);
      try {
        const data = await getReviewDetail(entryId);
        setDetail(data);
        const criteria = data.challenge.criteria;
        const restored = edits.restore(data.review, criteria);
        const patch = reviewPatch(restored.edits);
        setConflict(restored.conflict);
        setAnswers(normalizeAnswers(criteria, { ...data.review.scores, ...patch.scores }));
        setNotes(String(patch.notes ?? data.review.notes ?? ""));
        if (restored.dropped.length > 0) setDropped(restored.dropped);
      } catch (err) {
        setLoadError(err);
        setDetail(null);
      } finally {
        setLoading(false);
      }
    },
    [edits, entryId],
  );

  useEffect(() => {
    void load();
  }, [load]);

  useUnsavedChangesGuard(dirty, { guardBrowserBack: true });
  // Leaving inside the app was confirmed; only a reload or a closed tab brings the edits back.
  useEffect(
    () => () => {
      if (pendingRef.current.size > 0) edits.discard();
    },
    [edits, pendingRef],
  );

  const panel = useMemo(() => detail?.challenge.criteria ?? [], [detail?.challenge.criteria]);
  const requiredUnansweredCount = useMemo(
    () => requiredUnanswered(panel, answers),
    [panel, answers],
  );

  const [firstTooLong] = answersTooLong(panel, answers);

  const save = useCallback(
    async (submit: boolean, overwrite = false) => {
      if (!detail) return;
      setSaving(submit ? "submit" : "draft");
      try {
        const sent = new Map(pendingRef.current);
        const before = serverRef.current;
        const send = async () => {
          const { review: latest } = await getReviewDetail(detail.entryId);
          const found = reconcileReviewEdits(
            { status: before.status, edits: sent },
            latest,
          ).conflict;
          if (found && !overwrite) {
            setConflict(found);
            throw new Error(found);
          }
          const patch = reviewPatch(sent);
          const unsent = submit ? unsentAnswers(panel, answers, latest) : {};
          const saved = await saveReviewFromOverview(detail.entryId, {
            ...patch,
            scores: { ...unsent, ...patch.scores },
            submit,
          });
          edits.settle(sent, saved);
        };
        await toast.promise(send(), {
          compactTitle: t("saveReview"),
          loading: { title: submit ? t("submitReview") : t("saveReview") },
          success: { title: submit ? t("reviewSubmitted") : t("evaluationUpdated") },
          error: { title: t("couldNotSaveReview") },
        });
        await load(false);
      } catch {
        // toast.promise rejects after showing the failure.
      } finally {
        setSaving(null);
      }
    },
    [answers, detail, edits, load, panel, pendingRef, serverRef, t],
  );

  const sendMessage = useCallback(async () => {
    if (!detail) return;
    if (!message.trim() || overLimit(message, MESSAGE_MAX)) {
      setMessageMissing(!message.trim());
      document.getElementById("team-message")?.focus();
      return;
    }
    setSending(true);
    try {
      await toast.promise(messageReviewTeam(detail.entryId, message.trim()), {
        compactTitle: t("toastMessageTeam"),
        loading: { title: t("sending") },
        success: ({ recipients }) => ({
          title: t("teamMessageSent", { count: recipients }),
        }),
        error: { title: t("couldNotSendTeamMessage") },
      });
      setMessage("");
      setMessageOpen(false);
    } catch {
      // toast.promise rejects after showing the failure.
    } finally {
      setSending(false);
    }
  }, [detail, message, t]);

  const back = {
    href: "/projects",
    label: t(projectsTitle(canAny(CAPABILITIES.PROJECTS_READ, CAPABILITIES.PROJECTS_EDIT))),
  };
  const reviewsBack = <BackLink {...back} />;

  if (loading) {
    return <SkeletonRecord />;
  }

  if (!detail) {
    return (
      <PageState
        title={apiErrorText(loadError, t, t("couldNotLoadReviews"))}
        description={t("reviewDetailAccessDesc")}
        back={back}
        error={loadError}
        onRetry={() => load()}
      />
    );
  }

  const { project, review, challenge } = detail;
  const room = detail.room && resolveRoom(detail.room, language);
  return (
    <PageLayout width="reading">
      <PageHeader
        context={reviewsBack}
        title={project.name}
        description={textForDisplay(challenge.title, language)}
        state={
          <>
            <QueueStatusBadge status={detail.status} />
            <ReviewStatusBadge status={review.status} />
          </>
        }
        secondaryActions={
          <>
            {canMessage && (
              <Button variant="outline" onClick={() => setMessageOpen(true)}>
                <PaperPlaneTiltIcon aria-hidden="true" className="size-4" />
                {t("messageTeam")}
              </Button>
            )}
            <LinkButton variant="outline" href={`/projects/${project.id}`}>
              {t("projectPage")}
            </LinkButton>
          </>
        }
      />

      <PageSection prominent title={t("projectDetailsTitle")}>
        <div className="space-y-4">
          <ProjectDescriptionLinks
            projectName={project.name}
            description={project.description}
            links={{
              demoUrl: project.demoUrl,
              githubUrl: project.githubUrl,
            }}
          />
          <dl className="grid gap-3 sm:grid-cols-2">
            {room && (
              <div>
                <dt className="text-muted-foreground text-sm">{t("colRoom")}</dt>
                <dd className="text-sm">{[room.name, room.location].filter(Boolean).join(", ")}</dd>
              </div>
            )}
            {review.updatedAt && (
              <div>
                <dt className="text-muted-foreground text-sm">{t("lastUpdated")}</dt>
                <dd className="text-sm">
                  {formatEventDate(review.updatedAt, language, "dateTime")}
                </dd>
              </div>
            )}
          </dl>
          {challenge.appliedChallenges.length > 0 && (
            <div>
              <p className="text-muted-foreground text-sm">{t("challengesLabel")}</p>
              <p className="text-sm">
                {challenge.appliedChallenges.map((item) => item.title).join(", ")}
              </p>
            </div>
          )}
          {project.members.length > 0 && (
            <div>
              <p className="flex items-center gap-2 type-label">
                <UsersIcon aria-hidden="true" className="text-muted-foreground size-4" />
                {t("teamMembersLabel")}
              </p>
              <p className="text-muted-foreground text-sm">
                {project.members.map((m) => m.name || m.email).join(", ")}
              </p>
            </div>
          )}
        </div>
      </PageSection>

      <PageSection prominent title={t("evaluationPanelTitle")}>
        {panel.length === 0 ? (
          <EmptyState art="list" inline title={t("noJudgingCriteria")} />
        ) : (
          <div className="space-y-(--space-within-section)">
            {requiredUnansweredCount > 0 && (
              <p className="text-muted-foreground text-sm">
                {requiredUnansweredCount === 1
                  ? t("requiredFieldUnansweredOne", { count: requiredUnansweredCount })
                  : t("requiredFieldUnansweredOther", { count: requiredUnansweredCount })}
              </p>
            )}
            <div className="divide-border divide-y">
              {panel.map((question) => (
                <QuestionField
                  key={question.key}
                  error={
                    submitChecked && question.required && !answerHasValue(answers[question.key])
                      ? t(missingAnswerKey(question))
                      : undefined
                  }
                  question={question}
                  framed={false}
                  value={answers[question.key]}
                  disabled={saving !== null}
                  onChange={(value) => {
                    setAnswers((current) => ({ ...current, [question.key]: value }));
                    const text = question.kind === "short_text" || question.kind === "long_text";
                    edits.edit(`scores.${question.key}`, value, text);
                  }}
                />
              ))}
            </div>
            <div className="space-y-2">
              <Label htmlFor="review-detail-notes">{t("privateNotesLabel")}</Label>
              <Textarea
                id="review-detail-notes"
                value={notes}
                disabled={saving !== null}
                onChange={(event) => {
                  setNotes(event.target.value);
                  edits.edit("notes", event.target.value, true);
                }}
              />
            </div>
          </div>
        )}
        {dropped && <DroppedAnswersAlert answers={dropped} onDismiss={() => setDropped(null)} />}
        {conflict && (
          <ReviewConflictAlert
            conflict={conflict}
            disabled={saving !== null}
            onDiscard={() => {
              edits.discard();
              void load(false);
            }}
            onKeep={() => void save(false, true)}
          />
        )}
        {panel.length > 0 && (
          <ActionGroup className="pt-4">
            {review.status !== "submitted" && (
              <Button
                disabled={saving !== null || conflict !== null}
                onClick={() => {
                  if (requiredUnansweredCount > 0) {
                    setSubmitChecked(true);
                    focusQuestion(unanswered(panel, answers).find((question) => question.required));
                  } else if (firstTooLong) focusQuestion(firstTooLong);
                  else void save(true);
                }}
                loading={saving === "submit"}
              >
                {t("submitReview")}
              </Button>
            )}
            <Button
              variant="outline"
              disabled={saving !== null || conflict !== null || !dirty}
              onClick={() => (firstTooLong ? focusQuestion(firstTooLong) : void save(false))}
              loading={saving === "draft"}
            >
              {review.status === "submitted" ? t("saveCorrection") : t("saveDraft")}
            </Button>
          </ActionGroup>
        )}
      </PageSection>

      {detail.versions.length > 0 && (
        <PageSection prominent title={t("evaluationVersionHistory")}>
          <ol className="space-y-2">
            {[...detail.versions].reverse().map((version) => (
              <li key={version.id} className="text-muted-foreground text-sm">
                <span className="text-foreground font-medium">
                  {version.authorName || t("judgeFallback")}
                </span>{" "}
                , {formatEventDate(version.createdAt, language, "dateTime")},{" "}
                {version.changedFields
                  .map((f) => changedFieldLabel(f, panel, t, language))
                  .join(", ")}
              </li>
            ))}
          </ol>
        </PageSection>
      )}

      <Modal
        open={messageOpen}
        pending={sending}
        onOpenChange={setMessageOpen}
        title={t("messageTeam")}
        description={t("messageTeamDesc")}
        icon={PaperPlaneTiltIcon}
        footer={
          <>
            <Button variant="outline" onClick={() => setMessageOpen(false)} disabled={sending}>
              {t("cancel")}
            </Button>
            <Button onClick={() => void sendMessage()} disabled={sending} loading={sending}>
              <PaperPlaneTiltIcon aria-hidden="true" className="size-4" />
              {t("sendMessage")}
            </Button>
          </>
        }
      >
        <div className="space-y-2">
          <Label htmlFor="team-message" required>
            {t("messageLabel")}
          </Label>
          <Textarea
            id="team-message"
            value={message}
            rows={5}
            disabled={sending}
            placeholder={t("messageTeamPlaceholder")}
            onChange={(event) => {
              setMessage(event.target.value);
              setMessageMissing(false);
            }}
            aria-required
            aria-invalid={messageMissing || overLimit(message, MESSAGE_MAX)}
            aria-describedby={`team-message-count${messageMissing ? " team-message-error" : ""}`}
          />
          <CharacterCount id="team-message-count" value={message} max={MESSAGE_MAX} />
          {messageMissing && (
            <FieldError id="team-message-error">{t("messageRequired")}</FieldError>
          )}
        </div>
      </Modal>
    </PageLayout>
  );
}
