"use client";

import {
  formatEtaMinutes,
  QUEUE_CARD_STEPS,
  QUEUE_STEP_NAME,
  type QueueStep,
  URGENT_STEPS,
} from "@hackos/shared/queue-ladder";
import { CheckCircleIcon } from "@phosphor-icons/react/dist/csr/CheckCircle";
import { ClockIcon } from "@phosphor-icons/react/dist/csr/Clock";
import Link from "next/link";
import type { ReactNode } from "react";
import { EmptyArt, type EmptyArtKind } from "@/components/common/empty-art";
import { PageSection, RowList } from "@/components/common/page-section";
import { StatusBadge } from "@/components/common/status-badge";
import { useDrawingMotion } from "@/hooks/use-drawing-motion";
import { type QueueTurn, useMyQueue } from "@/hooks/use-my-queue";
import { useLocale } from "@/lib/i18n";
import { useSessionContext } from "@/lib/session";
import type { Tone } from "@/lib/tones";
import { cn } from "@/lib/utils";

const TONE: Record<QueueStep, Tone> = {
  waiting: "neutral",
  getReady: "brand",
  goToDoor: "warning",
  enterNow: "success",
  presenting: "brand",
  done: "neutral",
};

const atRoom = ({ step }: QueueTurn) => QUEUE_CARD_STEPS.includes(step);

const ART: Record<QueueStep, EmptyArtKind> = {
  waiting: "queueWaiting",
  getReady: "queueGetReady",
  goToDoor: "queueGoToDoor",
  enterNow: "queueEnterNow",
  presenting: "queuePresenting",
  done: "queueDone",
};

const GUIDANCE = {
  waiting: "queueTourWaitingBody",
  getReady: "queueTourGetReadyBody",
  goToDoor: "queueActionGoToDoor",
  enterNow: "queueActionEnter",
  presenting: null,
  done: null,
} as const satisfies Record<QueueStep, string | null>;

/** H29, H31, H38: what the team does now. Once it is called, the room is the headline. */
function QueueLead({ turn }: { turn: QueueTurn }) {
  const { t } = useLocale();
  const { step, entry } = turn;
  const room = atRoom(turn) ? entry.room : null;
  const guidance = GUIDANCE[step];
  const drawing = useDrawingMotion();
  return (
    <div
      {...drawing}
      role={URGENT_STEPS.includes(step) ? "alert" : undefined}
      data-slot="queue-lead"
      className="space-y-2 pt-6 pb-2 text-center"
    >
      <EmptyArt kind={ART[step]} className="mx-auto h-39 w-52" />
      {room ? (
        <>
          <StatusBadge tone={TONE[step]} className="font-semibold">
            {t(QUEUE_STEP_NAME[step])}
          </StatusBadge>
          <p className="type-page-title wrap-anywhere">{room.name}</p>
          {room.location && (
            <p className="text-sm text-muted-foreground wrap-anywhere">{room.location}</p>
          )}
        </>
      ) : (
        <p className="type-page-title">{t(QUEUE_STEP_NAME[step])}</p>
      )}
      {guidance && (
        <p className={cn("text-sm text-balance", room ? "font-medium" : "text-muted-foreground")}>
          {t(guidance)}
        </p>
      )}
      {atRoom(turn) && (
        <p className="text-sm text-muted-foreground wrap-anywhere">{entry.challengeTitle}</p>
      )}
    </div>
  );
}

function WaitingRow({
  turn: { step, entry },
  href,
}: {
  turn: QueueTurn;
  /** The project's page, for a list that mixes projects: the row then names it. */
  href?: string;
}) {
  const { t } = useLocale();
  const done = step === "done";
  const eta = done ? null : formatEtaMinutes(entry.etaMinutes, t);
  const rooms = entry.rooms.map((room) => room.name).join(", ");
  const className = "flex min-w-0 items-start gap-4 py-3";
  const content = (
    <>
      <div className="w-16 shrink-0 text-center">
        {done ? (
          <CheckCircleIcon aria-hidden="true" className="mx-auto size-7 text-muted-foreground" />
        ) : (
          entry.position != null && (
            <p>
              <span className="type-figure block">{entry.position}</span>{" "}
              <span className="type-meta">{t("queuePositionLabel")}</span>
            </p>
          )
        )}
      </div>
      <div className="min-w-0 flex-1 space-y-1 text-sm">
        <p className="font-medium wrap-anywhere">{entry.challengeTitle}</p>
        {href && <p className="text-muted-foreground wrap-anywhere">{entry.repoName}</p>}
        {step !== "waiting" && (
          <StatusBadge tone={TONE[step]}>{t(QUEUE_STEP_NAME[step])}</StatusBadge>
        )}
        {href && step === "getReady" && <p className="text-pretty">{t("queueStepGetReadyHint")}</p>}
        {eta && (
          <p className="flex items-center gap-1 tabular-nums">
            <ClockIcon aria-hidden="true" className="size-4 shrink-0" />
            {(entry.etaMinutes ?? 0) > 0 ? t("queueEtaLine", { eta }) : eta}
          </p>
        )}
        {!done && rooms && (
          <p className="text-muted-foreground wrap-anywhere">
            {t(entry.rooms.length === 1 ? "queuePresentInOne" : "queuePresentInMany", { rooms })}
          </p>
        )}
      </div>
    </>
  );
  return (
    <div className="list-row">
      {href ? (
        <Link href={href} className={cn("row-target", className)}>
          {content}
        </Link>
      ) : (
        <div className={className}>{content}</div>
      )}
    </div>
  );
}

/** H38: a team's turns. The most urgent one takes the place of `children`, the project's state. */
export function MyQueue({ projectId, children }: { projectId: number; children?: ReactNode }) {
  const { t } = useLocale();
  const turns = useMyQueue({ enabled: true, projectId });
  const calls = turns.filter(atRoom);
  const leads = calls.length > 0 ? calls : turns.slice(0, 1);
  const rows = turns.filter((turn) => !atRoom(turn));
  return (
    <>
      {leads.length === 0 && children}
      {leads.map((turn) => (
        <QueueLead key={`${turn.entry.entryId}-${turn.step}`} turn={turn} />
      ))}
      {rows.length > 0 && (
        <PageSection prominent title={t("myQueue")}>
          <RowList>
            {rows.map((turn) => (
              <WaitingRow key={turn.entry.entryId} turn={turn} />
            ))}
          </RowList>
        </PageSection>
      )}
    </>
  );
}

/** H38: on Home a call is already the first thing to do, so only the waiting is listed. */
export function HomeQueue() {
  const { t } = useLocale();
  const { me } = useSessionContext();
  const turns = useMyQueue({ enabled: me?.hasProject ?? false });
  const rows = turns.filter((turn) => !atRoom(turn) && turn.step !== "done");
  if (rows.length === 0) return null;
  return (
    <PageSection prominent title={t("myQueue")}>
      <RowList>
        {rows.map((turn) => (
          <WaitingRow
            key={turn.entry.entryId}
            turn={turn}
            href={`/my-project/${turn.entry.repoId}`}
          />
        ))}
      </RowList>
    </PageSection>
  );
}
