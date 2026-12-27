"use client";

import { useState } from "react";
import { Property, PropertyList } from "@/components/common/property-list";
import { HoverHint } from "@/components/ui/tooltip";
import { textForDisplay } from "@/lib/challenges";

// H32, H33, H36-H39

import { youtubeEmbedUrl } from "@hackos/shared/youtube";
import { ArrowSquareOutIcon } from "@phosphor-icons/react/dist/csr/ArrowSquareOut";
import { GitCommitIcon } from "@phosphor-icons/react/dist/csr/GitCommit";
import { GitPullRequestIcon } from "@phosphor-icons/react/dist/csr/GitPullRequest";
import { PauseIcon } from "@phosphor-icons/react/dist/csr/Pause";
import { PlayIcon } from "@phosphor-icons/react/dist/csr/Play";
import { StopIcon } from "@phosphor-icons/react/dist/csr/Stop";
import { AlertModal } from "@/components/common/alert-modal";
import { ContextualError } from "@/components/common/contextual-error";
import { LaneSection } from "@/components/common/live-bar";
import { StatusBadge } from "@/components/common/status-badge";
import { UserAvatar } from "@/components/common/user-avatar";
import { ProjectAnswers } from "@/components/projects/project-answers";
import { Button } from "@/components/ui/button";
import { NewTabNote } from "@/components/ui/new-tab-note";
import { Progress } from "@/components/ui/progress";
import { useNow } from "@/hooks/use-now";
import { useServerResource } from "@/hooks/use-server-resource";
import { apiErrorText } from "@/lib/api-error-text";
import type { Challenge } from "@/lib/challenges";
import { externalUrlHref } from "@/lib/external-url";
import { useLocale } from "@/lib/i18n";
import {
  canTransition,
  preparationElapsedSeconds,
  presentationTimerState,
} from "@/lib/judging-workspace";
import type { QueueEntry } from "@/lib/queue";
import { cn } from "@/lib/utils";
import { challengeName, entryLabel, secondsLabel } from "./helpers";
import { JUDGING_ANCHORS, judgingAnchor } from "./judging-anchors";
import { useJudgingSource } from "./judging-source";

/** The evaluation window follows so it ends up in front. */
function openProjectLink(
  event: React.MouseEvent<HTMLAnchorElement>,
  href: string,
  onExternalOpen?: () => void,
) {
  if (!onExternalOpen) return;
  event.preventDefault();
  window.open(href, "_blank", "noopener,noreferrer");
  onExternalOpen();
}

export function PresentationPanel({
  entry,
  challenge,
  canJudge,
  busy,
  preparationSeconds,
  presentationMinutes,
  detailsOpen,
  onExternalOpen,
  onEntryAction,
}: {
  entry: QueueEntry;
  challenge: Challenge | null;
  canJudge: boolean;
  busy: string | null;
  preparationSeconds: number | null;
  /** H39: the time a presentation started now would get. */
  presentationMinutes: number | null;
  detailsOpen?: boolean;
  onExternalOpen?: () => void;
  onEntryAction: (
    entry: QueueEntry,
    action: "pause-timer" | "resume-timer" | "start" | "complete" | "send-back",
    body: Record<string, unknown> | undefined,
    label: string,
  ) => void;
}) {
  const { t } = useLocale();
  const isPresenting = entry.status === "presenting";
  const isReady = entry.status === "in_room";
  // H33 (#59): a judging decision, so never offered in Queue Operations.
  const canSendBack = isPresenting || isReady;
  // #926
  const nextTimerAction = entry.presentation_paused_at ? "resume-timer" : "pause-timer";
  const timerAction = canTransition(entry.status, nextTimerAction) ? nextTimerAction : null;
  const timerLabel =
    timerAction === "resume-timer" ? "resumePresentationTimer" : "pausePresentationTimer";

  const [confirmSendBack, setConfirmSendBack] = useState(false);
  return (
    <LaneSection
      {...judgingAnchor(JUDGING_ANCHORS.project, entry.id)}
      title={t("judgingInRoom")}
      action={
        <div className="flex items-center gap-3">
          {canSendBack && (
            <Button
              {...judgingAnchor(JUDGING_ANCHORS.sendBack, entry.id)}
              type="button"
              variant="outline"
              size="xs"
              disabled={!canJudge || busy != null}
              onClick={() => setConfirmSendBack(true)}
            >
              {t("requeueWaitingRoom")}
            </Button>
          )}
        </div>
      }
    >
      <div data-enter key={entry.status} className="flex flex-col gap-4 pt-4">
        <h2 className="type-section-title text-balance">{entryLabel(entry, t)}</h2>
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div
            {...judgingAnchor(JUDGING_ANCHORS.timers, entry.id)}
            className="min-h-16 min-w-0 flex-1"
          >
            {isPresenting ? (
              <PresentationTimer
                startedAt={entry.presentation_started_at}
                totalMinutes={
                  entry.presentation_total_seconds != null
                    ? entry.presentation_total_seconds / 60
                    : null
                }
                pausedAt={entry.presentation_paused_at ?? null}
                pausedSeconds={entry.presentation_paused_seconds ?? 0}
              />
            ) : (
              <PreparationTimer
                enteredAt={entry.room_entered_at ?? null}
                startedAt={entry.presentation_started_at}
                scheduledSeconds={preparationSeconds}
                presentationMinutes={presentationMinutes}
              />
            )}
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {/* Never where Start was: a double press would end the turn it has just started. */}
            {isPresenting && (
              <Button
                {...judgingAnchor(JUDGING_ANCHORS.endPresentation, entry.id)}
                variant="outline"
                disabled={!canJudge || busy != null}
                loading={busy === `complete-${entry.id}`}
                onClick={() => onEntryAction(entry, "complete", undefined, t("presentationEnded"))}
              >
                <StopIcon aria-hidden="true" className="size-4" />
                {t("endPresentation")}
              </Button>
            )}
            {timerAction ? (
              <Button
                {...judgingAnchor(JUDGING_ANCHORS.timerToggle, entry.id)}
                variant={timerAction === "resume-timer" ? "default" : "outline"}
                disabled={!canJudge || busy != null}
                loading={busy === `${timerAction}-${entry.id}`}
                onClick={() => onEntryAction(entry, timerAction, undefined, t(timerLabel))}
              >
                {timerAction === "resume-timer" ? (
                  <PlayIcon aria-hidden="true" className="size-4" />
                ) : (
                  <PauseIcon aria-hidden="true" className="size-4" />
                )}
                {t(timerLabel)}
              </Button>
            ) : (
              <Button
                {...judgingAnchor(JUDGING_ANCHORS.start, entry.id)}
                size="lg"
                disabled={!canJudge || !isReady || busy != null}
                loading={busy === `start-${entry.id}`}
                onClick={() => onEntryAction(entry, "start", undefined, t("presentationStarted"))}
              >
                <PlayIcon aria-hidden="true" className="size-4" />
                {t("startPresentation")}
              </Button>
            )}
          </div>
        </div>
        <AlertModal
          open={confirmSendBack}
          onOpenChange={setConfirmSendBack}
          title={t("confirmSendBackTitle", { team: entryLabel(entry, t) })}
          description={t("confirmSendBackDescription")}
          cancelLabel={t("cancel")}
          confirmLabel={t("requeueWaitingRoom")}
          warning
          autoClose
          onConfirm={() =>
            onEntryAction(
              entry,
              "send-back",
              { reason: "Re-queued to waiting room" },
              t("teamSentBackWaiting"),
            )
          }
        />
        <ProjectInfo
          entry={entry}
          challenge={challenge}
          detailsOpen={detailsOpen}
          onExternalOpen={onExternalOpen}
        />
      </div>
    </LaneSection>
  );
}

function ProjectInfo({
  entry,
  challenge,
  detailsOpen = false,
  onExternalOpen,
}: {
  entry: QueueEntry;
  challenge: Challenge | null;
  detailsOpen?: boolean;
  onExternalOpen?: () => void;
}) {
  const { t, language } = useLocale();
  const { api, cacheScope, projectHref, useProjectActivity } = useJudgingSource();
  const members = entry.repo_members ?? [];
  const resource = useServerResource(
    [`${cacheScope}-project`, entry.repo_id],
    async (signal) => {
      const [project, challenges] = await Promise.all([
        api.getProject(entry.repo_id, signal),
        api.getProjectQueues(entry.repo_id),
      ]);
      return { project, challenges };
    },
    { enabled: Boolean(entry.repo_id) },
  );
  const repoChallenges = resource.data?.challenges ?? [];
  const project = resource.data?.project;
  // Every link appears exactly once; YouTube videos are already embedded in the details.
  const urlFields = (project?.template ?? []).flatMap((field) => {
    const isUrlField =
      !field.project_video && (field.judging_link || field.validation?.text_condition === "url");
    const href = isUrlField ? externalUrlHref(String(project?.responses[field.key] ?? "")) : null;
    return href && !youtubeEmbedUrl(href)
      ? [{ key: field.key, label: textForDisplay(field.label, language), href }]
      : [];
  });
  const links = [
    { label: "GitHub", href: project?.githubUrl ?? entry.repo_github_url },
    { label: t("projectDemoLink"), href: project?.demoUrl ?? entry.repo_demo_url },
  ]
    .filter(
      (link): link is { label: string; href: string } =>
        Boolean(link.href) && !youtubeEmbedUrl(link.href ?? ""),
    )
    .concat(urlFields)
    .filter((link, i, all) => all.findIndex((other) => other.href === link.href) === i);
  const projectAnswers = project && (
    <ProjectAnswers
      project={project}
      language={language ?? "en"}
      omitFieldKeys={urlFields.map((field) => field.key)}
    />
  );
  const activity = useProjectActivity(entry.repo_id);

  // Every challenge sharing the room's queue is being judged now.
  const nowGroup = repoChallenges.find((row) => row.id === entry.challenge_id)?.queue_group_id;
  const isNow = (row: { id: number; queue_group_id?: number | null }) =>
    row.id === entry.challenge_id || (nowGroup != null && row.queue_group_id === nowGroup);
  const queues =
    repoChallenges.length > 0
      ? repoChallenges
      : challenge
        ? [
            {
              id: entry.challenge_id,
              title: challengeName(t, challenge, entry.challenge_id, language),
              queue_group_id: null,
              status: entry.status,
              room_id: null,
              room_name: null,
            },
          ]
        : [];

  const teamMembers = members
    .map((member) => ({
      member,
      label: `${member.name ?? ""} ${member.surname ?? ""}`.trim() || member.email,
    }))
    .filter(({ label }) => Boolean(label));
  const projectLink = { label: t("projectPage"), href: projectHref(entry.repo_id) };
  return (
    <div className="space-y-4">
      {Boolean(resource.error) && (
        <ContextualError
          message={apiErrorText(resource.error, t, t("couldNotLoadProject"))}
          error={resource.error}
          onRetry={resource.reload}
        />
      )}
      <nav
        aria-label={t("projectLinks")}
        className="flex flex-wrap items-center gap-x-(--space-within-section) gap-y-1 border-t border-border pt-4 text-sm"
      >
        {[projectLink, ...links].map((link) => (
          <a
            key={link.href}
            {...(link === projectLink ? judgingAnchor(JUDGING_ANCHORS.openProject, entry.id) : {})}
            href={link.href}
            target="_blank"
            rel="noreferrer"
            className="text-primary inline-flex items-center gap-1 font-medium underline-offset-4 hover:underline"
            onClick={(event) => openProjectLink(event, link.href, onExternalOpen)}
          >
            {link.label}
            <ArrowSquareOutIcon aria-hidden="true" className="size-3.5" />
            <NewTabNote />
          </a>
        ))}
        {activity && (
          <span className="text-muted-foreground ml-auto inline-flex items-center gap-4 tabular-nums">
            <HoverHint text={t("githubCommits")}>
              <span
                className="inline-flex items-center gap-(--space-related)"
                role="img"
                aria-label={`${t("githubCommits")}: ${activity.commits}`}
              >
                <GitCommitIcon aria-hidden="true" className="size-4" />
                {activity.commits}
              </span>
            </HoverHint>
            <HoverHint text={t("githubPullRequests")}>
              <span
                className="inline-flex items-center gap-(--space-related)"
                role="img"
                aria-label={`${t("githubPullRequests")}: ${activity.pullRequests}`}
              >
                <GitPullRequestIcon aria-hidden="true" className="size-4" />
                {activity.pullRequests}
                {activity.merged > 0 && (
                  <span className="text-xs">
                    ({activity.merged} {t("githubMerged")})
                  </span>
                )}
              </span>
            </HoverHint>
          </span>
        )}
      </nav>
      <PropertyList compact fold={false} title={t("projectDetailsTitle")} className="text-sm">
        <Property label={t("membersLabel")}>
          <span className="flex flex-wrap gap-x-4 gap-y-(--space-related)">
            {teamMembers.map(({ member, label }) => (
              <span key={member.userId ?? member.email} className="inline-flex items-center gap-2">
                <UserAvatar
                  decorative
                  name={label}
                  userId={member.userId ?? undefined}
                  image={member.image}
                  className="size-6"
                  enlarge="control"
                />
                {label}
              </span>
            ))}
          </span>
        </Property>
        {queues.length > 0 && (
          <Property label={t("judgingChallenges")}>
            {[...queues]
              .sort((a, b) => Number(isNow(b)) - Number(isNow(a)))
              .map((queue) => queue.title)
              .join(", ")}
          </Property>
        )}
      </PropertyList>

      {detailsOpen && project && (
        <div className="space-y-4 border-t border-border pt-4">{projectAnswers}</div>
      )}
    </div>
  );
}

function PresentationTimer({
  startedAt,
  totalMinutes,
  pausedAt = null,
  pausedSeconds = 0,
}: {
  pausedAt?: string | null;
  pausedSeconds?: number;
  startedAt: string | null;
  /** H39 */
  totalMinutes: number | null;
}) {
  const { t } = useLocale();
  const now = useNow(1000);

  // #926: goal and pause state are persisted, shared by all judges and reloads.
  const {
    elapsedSeconds,
    totalSeconds,
    progressValue,
    tone: timerTone,
  } = presentationTimerState(startedAt, totalMinutes, now, pausedAt, pausedSeconds);
  // On time stays unspoken.
  const cueText = pausedAt
    ? t("presentationTimerPaused")
    : timerTone === "danger"
      ? t("timeLimitExceeded")
      : timerTone === "warning"
        ? t("wrapUp")
        : null;

  return (
    <div className="flex flex-col gap-2">
      <p className="flex flex-wrap items-center gap-x-3">
        <span
          className={cn(
            "type-figure text-4xl whitespace-nowrap",
            timerTone === "warning" && "text-warning",
            timerTone === "danger" && "text-destructive",
          )}
        >
          {secondsLabel(elapsedSeconds)}
        </span>
        {totalSeconds != null && (
          <span className="text-muted-foreground text-base tabular-nums">
            / {secondsLabel(totalSeconds)}
          </span>
        )}
        {cueText && (
          <span
            className={cn(
              "type-label",
              timerTone === "warning" && "text-warning",
              timerTone === "danger" && "text-destructive",
            )}
          >
            {cueText}
          </span>
        )}
      </p>
      <Progress
        aria-label={t("presentationTimerProgress")}
        value={progressValue}
        size="thin"
        tone={timerTone === "warning" || timerTone === "danger" ? timerTone : "default"}
      />
    </div>
  );
}

/** H32: the presentation's own clock stays at zero, so preparing never looks like presenting. */
function PreparationTimer({
  enteredAt,
  startedAt,
  scheduledSeconds,
  presentationMinutes,
}: {
  enteredAt: string | null;
  startedAt: string | null;
  scheduledSeconds: number | null;
  presentationMinutes: number | null;
}) {
  const { t } = useLocale();
  const now = useNow(startedAt ? null : 1000);
  const seconds = preparationElapsedSeconds(enteredAt, startedAt, now);
  const over = seconds != null && scheduledSeconds != null && seconds > scheduledSeconds;
  return (
    <div className="flex flex-col gap-1">
      <p className="flex flex-wrap items-center gap-x-3">
        <span className="type-figure text-muted-foreground text-4xl">{secondsLabel(0)}</span>
        {presentationMinutes != null && (
          <span className="text-muted-foreground text-base tabular-nums">
            / {secondsLabel(presentationMinutes * 60)}
          </span>
        )}
        <StatusBadge tone="warning">{t("presentationNotStarted")}</StatusBadge>
      </p>
      {seconds != null && (
        <p className="text-muted-foreground text-sm tabular-nums">
          {t("preparationTime")}{" "}
          <span className={cn("font-medium", over ? "text-warning" : "text-foreground")}>
            {secondsLabel(seconds)}
          </span>
          {scheduledSeconds != null && ` / ${secondsLabel(scheduledSeconds)}`}
        </p>
      )}
    </div>
  );
}
