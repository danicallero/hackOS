"use client";

// Review detail (H46 gap-fill): the ficha behind a reviews-overview row —
// project and team, the challenge's judging panel questions WITH the answers
// recorded for this entry, the edit history, and two actions: correct the
// evaluation out of band, or message the team (H29 queue channel) to call them
// back. Visibility is scoped server-side exactly like the overview list.

import { CAPABILITIES } from "@hackos/shared/capabilities";
import { PaperPlaneTiltIcon } from "@phosphor-icons/react/dist/csr/PaperPlaneTilt";
import { UsersIcon } from "@phosphor-icons/react/dist/csr/Users";
import Link from "next/link";
import { useParams } from "next/navigation";
import { useCallback, useEffect, useMemo, useState } from "react";
import { BackLink } from "@/components/common/back-link";
import { EmptyState } from "@/components/common/empty-state";
import { Modal } from "@/components/common/modal";
import { PageHeader } from "@/components/common/page-header";
import { PageLayout } from "@/components/common/page-layout";
import { PageSection } from "@/components/common/page-section";
import { QuestionField } from "@/components/common/question-field";
import { QueueStatusBadge } from "@/components/common/queue-status-badge";
import { ReviewStatusBadge } from "@/components/common/review-status-badge";
import { SkeletonRecord } from "@/components/common/skeletons";
import { ProjectDescriptionLinks } from "@/components/projects/project-description-links";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { apiErrorText } from "@/lib/api-error-text";
import { changedFieldLabel, requiredUnanswered } from "@/lib/attempt-review";
import { textForDisplay } from "@/lib/challenges";
import { formatEventDate } from "@/lib/datetime";
import { useLocale } from "@/lib/i18n";
import { type Answers, normalizeAnswers } from "@/lib/question-answers";
import {
  getReviewDetail,
  messageReviewTeam,
  type ReviewDetail,
  saveReviewFromOverview,
} from "@/lib/queue";
import { useSessionContext } from "@/lib/session";
import { toast } from "@/lib/toast";

export default function ReviewDetailPage() {
  const params = useParams<{ entryId: string }>();
  const entryId = Number(params.entryId);
  const { t, language } = useLocale();
  const { can } = useSessionContext();
  const canMessage = can(CAPABILITIES.NOTIFICATIONS_SEND);

  const [detail, setDetail] = useState<ReviewDetail | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [answers, setAnswers] = useState<Answers>({});
  const [notes, setNotes] = useState("");
  const [dirty, setDirty] = useState(false);
  const [saving, setSaving] = useState(false);
  const [messageOpen, setMessageOpen] = useState(false);
  const [message, setMessage] = useState("");
  const [sending, setSending] = useState(false);

  // Only the first load replaces the page with a spinner; a reload after saving keeps the form (and scroll) in place.
  const load = useCallback(
    async (initial = true) => {
      if (!Number.isFinite(entryId)) return;
      if (initial) setLoading(true);
      setLoadError(null);
      try {
        const data = await getReviewDetail(entryId);
        setDetail(data);
        setAnswers(normalizeAnswers(data.challenge.criteria, data.review.scores));
        setNotes(data.review.notes ?? "");
        setDirty(false);
      } catch (err) {
        setLoadError(apiErrorText(err, t, t("couldNotLoadReviews")));
        setDetail(null);
      } finally {
        setLoading(false);
      }
    },
    [entryId, t],
  );

  useEffect(() => {
    void load();
  }, [load]);

  const panel = useMemo(() => detail?.challenge.criteria ?? [], [detail?.challenge.criteria]);
  const requiredUnansweredCount = useMemo(
    () => requiredUnanswered(panel, answers),
    [panel, answers],
  );

  const save = useCallback(
    async (submit: boolean) => {
      if (!detail) return;
      setSaving(true);
      try {
        await toast.promise(
          saveReviewFromOverview(detail.entryId, { scores: answers, notes, submit }),
          {
            compactTitle: t("saveReview"),
            loading: { title: submit ? t("submitReview") : t("saveReview") },
            success: { title: submit ? t("reviewSubmitted") : t("evaluationUpdated") },
            error: { title: t("couldNotSaveReview") },
          },
        );
        await load(false);
      } catch {
        // The promise toast already reports the failure.
      } finally {
        setSaving(false);
      }
    },
    [answers, detail, load, notes, t],
  );

  const sendMessage = useCallback(async () => {
    if (!detail || !message.trim()) return;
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
      // The promise toast already reports the failure.
    } finally {
      setSending(false);
    }
  }, [detail, message, t]);

  const reviewsBack = <BackLink href="/projects" label={t("projects")} />;

  if (loading) {
    return <SkeletonRecord />;
  }

  if (!detail) {
    return (
      <PageLayout width="reading">
        <PageHeader context={reviewsBack} title={t("reviewDetailTitle")} />
        <EmptyState
          art="warning"
          title={loadError ?? t("couldNotLoadReviews")}
          description={t("reviewDetailAccessDesc")}
        />
      </PageLayout>
    );
  }

  const { project, review, room, challenge } = detail;
  return (
    <PageLayout width="reading">
      <PageHeader
        context={reviewsBack}
        title={project.name}
        description={textForDisplay(challenge.title, language)}
        state={
          <div className="flex flex-wrap items-center gap-2">
            <QueueStatusBadge status={detail.status} />
            <ReviewStatusBadge status={review.status} />
          </div>
        }
        primaryAction={
          canMessage ? (
            <Button onClick={() => setMessageOpen(true)}>
              <PaperPlaneTiltIcon aria-hidden="true" className="size-4" />
              {t("messageTeam")}
            </Button>
          ) : undefined
        }
        secondaryActions={
          <Button asChild variant="outline">
            <Link href={`/projects/${project.id}`}>{t("openProject")}</Link>
          </Button>
        }
      />

      <PageSection prominent title={t("projectDetailsTitle")}>
        <div className="space-y-4">
          <ProjectDescriptionLinks
            description={project.description}
            links={{
              demoUrl: project.demoUrl,
              githubUrl: project.githubUrl,
            }}
          />
          <dl className="grid gap-3 sm:grid-cols-2">
            <div>
              <dt className="text-muted-foreground text-sm">{t("colRoom")}</dt>
              <dd className="text-sm">
                {room ? `${room.name}${room.location ? ` · ${room.location}` : ""}` : "—"}
              </dd>
            </div>
            <div>
              <dt className="text-muted-foreground text-sm">{t("lastUpdated")}</dt>
              <dd className="text-sm">
                {review.updatedAt ? formatEventDate(review.updatedAt, language, "dateTime") : "—"}
              </dd>
            </div>
          </dl>
          <div>
            <p className="text-muted-foreground text-sm">{t("challengesLabel")}</p>
            <p className="text-sm">
              {challenge.appliedChallenges.length === 0
                ? "—"
                : challenge.appliedChallenges.map((item) => item.title).join(" · ")}
            </p>
          </div>
          <div>
            <p className="flex items-center gap-2 type-label">
              <UsersIcon aria-hidden="true" className="text-muted-foreground size-4" />
              {t("teamMembersLabel")}
            </p>
            <p className="text-muted-foreground text-sm">
              {project.members.length === 0
                ? "—"
                : project.members.map((m) => m.name || m.email).join(", ")}
            </p>
          </div>
        </div>
      </PageSection>

      <PageSection prominent title={t("evaluationPanelTitle")}>
        {panel.length === 0 ? (
          <EmptyState art="list" inline title={t("noJudgingCriteria")} />
        ) : (
          <div className="space-y-(--page-section-gap)">
            {requiredUnansweredCount > 0 && (
              <p className="text-muted-foreground text-sm">
                {requiredUnansweredCount === 1
                  ? t("requiredFieldUnansweredOne", { count: requiredUnansweredCount })
                  : t("requiredFieldUnansweredOther", { count: requiredUnansweredCount })}
              </p>
            )}
            <div className="divide-border/60 divide-y">
              {panel.map((question) => (
                <QuestionField
                  key={question.key}
                  question={question}
                  framed={false}
                  value={answers[question.key]}
                  disabled={saving}
                  onChange={(value) => {
                    setAnswers((current) => ({ ...current, [question.key]: value }));
                    setDirty(true);
                  }}
                />
              ))}
            </div>
            <div className="space-y-2">
              <Label htmlFor="review-detail-notes">{t("notesLabel")}</Label>
              <Textarea
                id="review-detail-notes"
                value={notes}
                disabled={saving}
                placeholder={t("privateJudgingNotes")}
                onChange={(event) => {
                  setNotes(event.target.value);
                  setDirty(true);
                }}
              />
            </div>
          </div>
        )}
        {panel.length > 0 && (
          <div className="flex flex-wrap justify-end gap-2 pt-4">
            <Button
              variant="outline"
              disabled={saving || !dirty}
              onClick={() => save(false)}
              loading={saving}
            >
              {review.status === "submitted" ? t("saveCorrection") : t("saveDraft")}
            </Button>
            {review.status !== "submitted" && (
              <Button
                disabled={saving || requiredUnansweredCount > 0}
                onClick={() => save(true)}
                loading={saving}
              >
                {t("submitReview")}
              </Button>
            )}
          </div>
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
                · {formatEventDate(version.createdAt, language, "dateTime")} ·{" "}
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
        onOpenChange={setMessageOpen}
        title={t("messageTeam")}
        description={t("messageTeamDesc")}
        icon={PaperPlaneTiltIcon}
        footer={
          <>
            <Button variant="outline" onClick={() => setMessageOpen(false)} disabled={sending}>
              {t("cancel")}
            </Button>
            <Button
              onClick={() => void sendMessage()}
              disabled={sending || !message.trim()}
              loading={sending}
            >
              <PaperPlaneTiltIcon aria-hidden="true" className="size-4" />
              {t("sendMessage")}
            </Button>
          </>
        }
      >
        <div className="space-y-2">
          <Label htmlFor="team-message">{t("messageLabel")}</Label>
          <Textarea
            id="team-message"
            value={message}
            maxLength={1000}
            rows={5}
            disabled={sending}
            placeholder={t("messageTeamPlaceholder")}
            onChange={(event) => setMessage(event.target.value)}
          />
        </div>
      </Modal>
    </PageLayout>
  );
}
