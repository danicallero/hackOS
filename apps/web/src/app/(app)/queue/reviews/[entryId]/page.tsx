"use client";

// H46, H29: visibility is scoped server-side like the overview list.

import { CAPABILITIES } from "@hackos/shared/capabilities";
import { resolveRoom } from "@hackos/shared/localized-text";
import { PaperPlaneTiltIcon } from "@phosphor-icons/react/dist/csr/PaperPlaneTilt";
import { UsersIcon } from "@phosphor-icons/react/dist/csr/Users";
import { useParams } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import { BackLink } from "@/components/common/back-link";
import { CharacterCount, overLimit } from "@/components/common/character-count";
import { Modal } from "@/components/common/modal";
import { PageHeader } from "@/components/common/page-header";
import { PageLayout } from "@/components/common/page-layout";
import { PageSection } from "@/components/common/page-section";
import { PageState } from "@/components/common/page-state";
import { isQueueStatusException, QueueStatusBadge } from "@/components/common/queue-status-badge";
import { KeyFacts } from "@/components/common/record-layout";
import { ReviewStatusBadge } from "@/components/common/review-status-badge";
import { SkeletonRecord } from "@/components/common/skeletons";
import { ProjectDescriptionLinks } from "@/components/projects/project-description-links";
import { Button } from "@/components/ui/button";
import { FieldError } from "@/components/ui/field-error";
import { Label } from "@/components/ui/label";
import { LinkButton } from "@/components/ui/link-button";
import { Textarea } from "@/components/ui/textarea";
import { apiErrorText } from "@/lib/api-error-text";
import { textForDisplay } from "@/lib/challenges";
import { formatEventDate } from "@/lib/datetime";
import { useLocale } from "@/lib/i18n";
import { projectsTitle } from "@/lib/nav";

import { getReviewDetail, messageReviewTeam, type ReviewDetail } from "@/lib/queue";
import { useSessionContext } from "@/lib/session";
import { toast } from "@/lib/toast";
import { EvaluationSection } from "./evaluation-section";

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
      } catch (err) {
        setLoadError(err);
        setDetail(null);
      } finally {
        setLoading(false);
      }
    },
    [entryId],
  );

  useEffect(() => {
    void load();
  }, [load]);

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
  const flaggedStage = isQueueStatusException(detail.status);
  return (
    <PageLayout width="reading">
      <PageHeader
        context={reviewsBack}
        title={project.name}
        description={textForDisplay(challenge.title, language)}
        state={
          flaggedStage || review.status === "draft" ? (
            <>
              {flaggedStage && <QueueStatusBadge status={detail.status} />}
              {review.status === "draft" && <ReviewStatusBadge status={review.status} />}
            </>
          ) : undefined
        }
        meta={
          !flaggedStage || review.status !== "draft" ? (
            <KeyFacts>
              {!flaggedStage && <QueueStatusBadge key="stage" status={detail.status} />}
              {review.status !== "draft" && (
                <ReviewStatusBadge key="review" status={review.status} />
              )}
            </KeyFacts>
          ) : undefined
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

      <EvaluationSection detail={detail} onSaved={() => load(false)} />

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
