"use client";

// H32, H33, H36

import { PauseIcon } from "@phosphor-icons/react/dist/csr/Pause";
import { PlayIcon } from "@phosphor-icons/react/dist/csr/Play";
import { useEffect, useState } from "react";
import { AlertModal } from "@/components/common/alert-modal";
import { Button } from "@/components/ui/button";
import { IconButton } from "@/components/ui/icon-button";
import { useLocale } from "@/lib/i18n";
import type { QueueEntry } from "@/lib/queue";
import { entryLabel } from "./helpers";
import { JUDGING_ANCHORS, judgingAnchor } from "./judging-anchors";

const SETTLE_MS = 1000;

export interface StageActionProps {
  /** The team in the room. */
  active: QueueEntry | null;
  /** The first team at the door. */
  next: QueueEntry | null;
  /** The first of the queue that can be called, for when nobody is at the door. */
  waiting: QueueEntry | null;
  canJudge: boolean;
  busy: string | null;
  onStageAction: (
    entry: QueueEntry,
    action:
      | "bring-in"
      | "start"
      | "pause-timer"
      | "resume-timer"
      | "complete"
      | "send-back"
      | "no-show",
    success: string,
    body?: Record<string, unknown>,
  ) => void;
  onCall: (entry: QueueEntry) => void;
}

/**
 * The main button changes under the pointer, also when another judge of the room presses theirs: a
 * press meant for what it said before must not end the turn that has just started.
 */
function useSettling(state: string): boolean {
  const [settled, setSettled] = useState(state);
  useEffect(() => {
    const timer = window.setTimeout(() => setSettled(state), SETTLE_MS);
    return () => window.clearTimeout(timer);
  }, [state]);
  return settled !== state;
}

/** Beside the clock it stops. */
export function TimerButton({
  active,
  canJudge,
  busy,
  onStageAction,
}: Pick<StageActionProps, "active" | "canJudge" | "busy" | "onStageAction">) {
  const { t } = useLocale();
  if (active?.status !== "presenting") return null;
  const paused = Boolean(active.presentation_paused_at);
  const label = t(paused ? "resumePresentationTimer" : "pausePresentationTimer");
  const Icon = paused ? PlayIcon : PauseIcon;
  return (
    <IconButton
      {...judgingAnchor(JUDGING_ANCHORS.pauseTimer, active.id)}
      variant={paused ? "outline" : "ghost"}
      label={label}
      disabled={!canJudge || busy != null}
      onClick={() => onStageAction(active, paused ? "resume-timer" : "pause-timer", label)}
    >
      <Icon aria-hidden="true" weight="fill" />
    </IconButton>
  );
}

/** The next step of the turn, always in the same corner. */
export function StageActions({
  active,
  next,
  waiting,
  canJudge,
  busy,
  onStageAction,
  onCall,
}: StageActionProps) {
  const { t } = useLocale();
  const [absent, setAbsent] = useState<QueueEntry | null>(null);
  const settling = useSettling(`${active?.id}-${active?.status}`);
  const disabled = !canJudge || busy != null;
  const step = nextStep({ active, next, waiting });
  if (!step) return null;
  const { team, kind } = step;
  const press = {
    start: () => onStageAction(team, "start", t("presentationStarted")),
    end: () => onStageAction(team, "complete", t("presentationEnded")),
    bringIn: () => onStageAction(team, "bring-in", t("teamBroughtInShort")),
    call: () => onCall(team),
  }[kind];
  const label = {
    start: t("startPresentation"),
    end: t("endPresentation"),
    bringIn: t("judgingBringInTeam", { team: entryLabel(team, t) }),
    call: t("judgingCallTeam", { team: entryLabel(team, t) }),
  }[kind];
  return (
    <div className="flex min-w-0 items-center gap-2 max-sm:w-full sm:max-w-[60%]">
      {kind === "bringIn" && (
        // On a phone the next team's name needs the whole row; the list has this too.
        <Button
          variant="ghost"
          className="max-sm:hidden"
          disabled={disabled}
          onClick={() => setAbsent(team)}
        >
          {t("noShow")}
        </Button>
      )}
      <Button
        {...judgingAnchor(ANCHOR[kind], team.id)}
        size="lg"
        className="min-w-0 shrink max-sm:flex-1 sm:w-64 lg:w-80"
        disabled={disabled}
        aria-disabled={settling || undefined}
        loading={["start", "complete", "bring-in", "manual"].some(
          (action) => busy === `${action}-${team.id}`,
        )}
        onClick={settling ? undefined : press}
      >
        <span className="truncate">{label}</span>
      </Button>
      {absent && (
        <AlertModal
          open
          onOpenChange={(open) => !open && setAbsent(null)}
          title={t("confirmNoShowTitle", { team: entryLabel(absent, t) })}
          description={t("confirmNoShowDescription")}
          cancelLabel={t("cancel")}
          confirmLabel={t("noShow")}
          destructive
          autoClose
          onConfirm={() =>
            onStageAction(absent, "no-show", t("noShowRecorded"), { reason: "No show" })
          }
        />
      )}
    </div>
  );
}

const ANCHOR = {
  start: JUDGING_ANCHORS.start,
  end: JUDGING_ANCHORS.endPresentation,
  bringIn: JUDGING_ANCHORS.nextTeam,
  call: JUDGING_ANCHORS.nextTeam,
} as const;

function nextStep({
  active,
  next,
  waiting,
}: Pick<StageActionProps, "active" | "next" | "waiting">): {
  kind: keyof typeof ANCHOR;
  team: QueueEntry;
} | null {
  if (active) return { kind: active.status === "in_room" ? "start" : "end", team: active };
  if (next) return { kind: "bringIn", team: next };
  return waiting && { kind: "call", team: waiting };
}

/** For a team that came in by mistake. */
export function SendBackModal({
  active,
  onStageAction,
  ...modal
}: {
  active: QueueEntry;
  open: boolean;
  onOpenChange: (open: boolean) => void;
} & Pick<StageActionProps, "onStageAction">) {
  const { t } = useLocale();
  return (
    <AlertModal
      {...modal}
      title={t("confirmSendBackTitle", { team: entryLabel(active, t) })}
      description={t("confirmSendBackDescription")}
      cancelLabel={t("cancel")}
      confirmLabel={t("requeueWaitingRoom")}
      warning
      autoClose
      onConfirm={() =>
        onStageAction(active, "send-back", t("teamSentBackWaiting"), {
          reason: "Re-queued to waiting room",
        })
      }
    />
  );
}
