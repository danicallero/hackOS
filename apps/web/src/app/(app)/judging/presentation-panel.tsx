"use client";

import { useState } from "react";

// The stage while a team is in the room (H32, H33, H36-H39): who it is, their
// project and team at a glance, and the presentation clock.

import { youtubeEmbedUrl } from "@hackos/shared/youtube";
import { ArrowSquareOutIcon } from "@phosphor-icons/react/dist/csr/ArrowSquareOut";
import { DotsThreeIcon } from "@phosphor-icons/react/dist/csr/DotsThree";
import { GitCommitIcon } from "@phosphor-icons/react/dist/csr/GitCommit";
import { GitPullRequestIcon } from "@phosphor-icons/react/dist/csr/GitPullRequest";
import { PauseIcon } from "@phosphor-icons/react/dist/csr/Pause";
import { PlayIcon } from "@phosphor-icons/react/dist/csr/Play";
import { AlertModal } from "@/components/common/alert-modal";
import { ContextualError } from "@/components/common/contextual-error";
import { IconButton } from "@/components/common/icon-button";
import { LaneSection } from "@/components/common/live-bar";
import { StatusBadge } from "@/components/common/status-badge";
import { ProjectAnswers } from "@/components/projects/project-answers";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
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

/** Opens the link in a new tab, then lets the evaluation window follow so it ends up in front. */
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
  detailsOpen,
  onExternalOpen,
  onEntryAction,
}: {
  entry: QueueEntry;
  challenge: Challenge | null;
  canJudge: boolean;
  busy: string | null;
  /** Track's configured preparation allowance; null until loaded. */
  preparationSeconds: number | null;
  detailsOpen?: boolean;
  /** Fired when a link leaves for another tab, so the evaluation can follow in its own window. */
  onExternalOpen?: () => void;
  onEntryAction: (
    entry: QueueEntry,
    action: "pause-timer" | "resume-timer" | "start" | "send-back",
    body: Record<string, unknown> | undefined,
    label: string,
  ) => void;
}) {
  const { t } = useLocale();
  const isPresenting = entry.status === "presenting";
  const isReady = entry.status === "in_room";
  // H33 (#59): a team that already reached the room or the stage can be sent
  // back to the top of the waiting room. This is a judging decision, so it only
  // lives here in the Judging Panel — never in the Queue Operations view.
  const canSendBack = isPresenting || isReady;
  // #926: one derivation of the clock action, gated by the shared state machine.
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
          <StatusBadge tone={isPresenting ? "success" : "info"}>
            {t(isPresenting ? "judgingStepPresenting" : "judgingStepInRoom")}
          </StatusBadge>
          {canSendBack && (
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <IconButton
                  {...judgingAnchor(JUDGING_ANCHORS.sendBack, entry.id)}
                  variant="ghost"
                  size="icon-xs"
                  label={t("moreActions")}
                  disabled={!canJudge || busy != null}
                >
                  <DotsThreeIcon aria-hidden="true" weight="bold" />
                </IconButton>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end">
                <DropdownMenuItem onSelect={() => setConfirmSendBack(true)}>
                  {t("requeueWaitingRoom")}
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          )}
        </div>
      }
    >
      <div data-enter key={entry.status} className="flex flex-col gap-4 pt-4">
        <h2 className="text-2xl leading-8 font-semibold text-balance">{entryLabel(entry, t)}</h2>
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div {...judgingAnchor(JUDGING_ANCHORS.timers, entry.id)} className="min-w-0 flex-1">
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
              />
            )}
          </div>
          <div className="flex shrink-0 items-center gap-2">
            {timerAction ? (
              <Button
                {...judgingAnchor(JUDGING_ANCHORS.timerToggle, entry.id)}
                variant="outline"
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
          title={t("confirmSendBackTitle")}
          description={t("confirmSendBackDescription")}
          cancelLabel={t("cancel")}
          confirmLabel={t("requeueWaitingRoom")}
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
  /** View project shows the project details unfolded. */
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
  // Every URL answer (judging links, URL-validated text) joins one row of links and
  // leaves the details, so each link appears exactly once. A YouTube video is already
  // embedded in the details, so it is never a link.
  const urlFields = (project?.template ?? []).flatMap((field) => {
    const isUrlField =
      !field.project_video && (field.judging_link || field.validation?.text_condition === "url");
    const href = isUrlField ? externalUrlHref(String(project?.responses[field.key] ?? "")) : null;
    return href && !youtubeEmbedUrl(href)
      ? [{ key: field.key, label: field.label[language ?? "en"] || field.label.en, href }]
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

  // Every challenge the project is queued in, shared queues included. All the ones that
  // share the room's queue are being judged now, so each reads Now.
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

  const memberNames = members
    .map((member) => `${member.name ?? ""} ${member.surname ?? ""}`.trim() || member.email)
    .filter(Boolean)
    .join(", ");
  const projectLink = { label: t("openProject"), href: projectHref(entry.repo_id) };
  return (
    <div className="space-y-4">
      {Boolean(resource.error) && (
        <ContextualError
          message={apiErrorText(resource.error, t, t("couldNotLoadProject"))}
          onRetry={resource.reload}
        />
      )}
      <nav
        aria-label={t("projectLinks")}
        className="flex flex-wrap items-center gap-x-5 gap-y-1 border-t border-border/60 pt-4 text-sm"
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
          </a>
        ))}
        {activity && (
          <span className="text-muted-foreground ml-auto inline-flex items-center gap-4 tabular-nums">
            <span
              className="inline-flex items-center gap-1.5"
              title={t("githubCommits")}
              role="img"
              aria-label={`${t("githubCommits")}: ${activity.commits}`}
            >
              <GitCommitIcon aria-hidden="true" className="size-4" />
              {activity.commits}
            </span>
            <span
              className="inline-flex items-center gap-1.5"
              title={t("githubPullRequests")}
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
          </span>
        )}
      </nav>
      <dl className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-6 gap-y-2 text-sm">
        <dt className="text-muted-foreground">{t("membersLabel")}</dt>
        <dd className="text-pretty">{memberNames}</dd>
        {queues.length > 0 && (
          <>
            <dt className="text-muted-foreground">{t("judgingChallenges")}</dt>
            <dd className="text-pretty">
              {[...queues]
                .sort((a, b) => Number(isNow(b)) - Number(isNow(a)))
                .map((queue) => queue.title)
                .join(", ")}
            </dd>
          </>
        )}
      </dl>

      {/* The project's own information only shows in View project; the card stays about the team. */}
      {detailsOpen && project && (
        <div className="space-y-4 border-t border-border/60 pt-4">{projectAnswers}</div>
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
  /** Already capped by the challenge's max and squeezed for remaining time (H39). */
  totalMinutes: number | null;
}) {
  const { t } = useLocale();
  const now = useNow(1000);

  // #926: every judge and reload uses the persisted goal and pause state.
  const {
    elapsedSeconds,
    totalSeconds,
    progressValue,
    tone: timerTone,
  } = presentationTimerState(startedAt, totalMinutes, now, pausedAt, pausedSeconds);
  // On time is the normal state and stays unspoken; only exceptions get words.
  const cueText = pausedAt
    ? t("presentationTimerPaused")
    : timerTone === "danger"
      ? t("timeLimitExceeded")
      : timerTone === "warning"
        ? t("wrapUp")
        : null;

  return (
    <div className="flex flex-col gap-2">
      <p className="flex flex-wrap items-baseline gap-x-3">
        <span
          className={cn(
            "text-4xl leading-10 font-semibold tabular-nums whitespace-nowrap",
            timerTone === "warning" && "text-warning",
            timerTone === "danger" && "text-destructive",
          )}
        >
          {secondsLabel(elapsedSeconds)}
        </span>
        {totalSeconds != null && (
          <span className="text-muted-foreground text-lg tabular-nums">
            / {secondsLabel(totalSeconds)}
          </span>
        )}
        {cueText && (
          <span
            className={cn(
              "text-sm font-medium",
              timerTone === "warning" && "text-warning",
              timerTone === "danger" && "text-destructive",
            )}
          >
            {cueText}
          </span>
        )}
      </p>
      <Progress
        value={progressValue}
        className={cn(
          "h-1",
          timerTone === "warning" && "**:data-[slot=progress-indicator]:bg-warning",
          timerTone === "danger" && "**:data-[slot=progress-indicator]:bg-destructive",
        )}
      />
    </div>
  );
}

function PreparationTimer({
  enteredAt,
  startedAt,
  scheduledSeconds,
}: {
  enteredAt: string | null;
  startedAt: string | null;
  scheduledSeconds: number | null;
}) {
  const { t } = useLocale();
  const now = useNow(startedAt ? null : 1000);
  const seconds = preparationElapsedSeconds(enteredAt, startedAt, now);
  if (seconds == null) return null;
  const over = scheduledSeconds != null && seconds > scheduledSeconds;
  return (
    <p className="flex flex-wrap items-baseline gap-x-3">
      <span
        className={cn("text-4xl leading-10 font-semibold tabular-nums", over && "text-destructive")}
      >
        {secondsLabel(seconds)}
      </span>
      {scheduledSeconds != null && (
        <span className="text-muted-foreground text-lg tabular-nums">
          / {secondsLabel(scheduledSeconds)}
        </span>
      )}
      <span className="text-muted-foreground text-sm">{t("presentationPreparationTime")}</span>
    </p>
  );
}
