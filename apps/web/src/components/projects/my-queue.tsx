"use client";

import { QUEUE_ART } from "@hackos/shared/mascot-art";
import {
  formatEtaLine,
  hiddenPlacesText,
  QUEUE_CARD_STEPS,
  QUEUE_STEP_NAME,
  type QueueStep,
  URGENT_STEPS,
} from "@hackos/shared/queue-ladder";
import { CheckCircleIcon } from "@phosphor-icons/react/dist/csr/CheckCircle";
import { ClockIcon } from "@phosphor-icons/react/dist/csr/Clock";
import Link from "next/link";
import { type ReactNode, useRef, useState } from "react";
import { EmptyArt } from "@/components/common/empty-art";
import { PageSection, RowList } from "@/components/common/page-section";
import { StatusBadge } from "@/components/common/status-badge";
import { ChangingNumber } from "@/components/projects/changing-number";
import { type QueueTurn, useMyQueue } from "@/hooks/use-my-queue";
import { useTravel } from "@/hooks/use-travel";
import { useWaitClock } from "@/hooks/use-wait-clock";
import { eventMoment } from "@/lib/datetime";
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

const GUIDANCE = {
  waiting: "queueTourWaitingBody",
  getReady: "queueTourGetReadyBody",
  goToDoor: "queueActionGoToDoor",
  enterNow: "queueActionEnter",
  presenting: null,
  done: null,
} as const satisfies Record<QueueStep, string | null>;

/** H38: before the judging starts there is no place to show, only when it will be there. */
function useHiddenText(turns: QueueTurn[]) {
  const { t, language } = useLocale();
  const hidden = turns.find(({ entry }) => entry.hidden)?.entry.hidden;
  return hidden ? hiddenPlacesText(hidden, t, eventMoment(language)) : null;
}

/** H29, H31, H38: what the team does now. Once it is called, the room is the headline. */
function QueueLead({ turn, replaces }: { turn: QueueTurn; replaces: boolean }) {
  const { t } = useLocale();
  const { step, entry } = turn;
  const room = atRoom(turn) ? entry.room : null;
  const hidden = useHiddenText([turn]);
  const guidance = GUIDANCE[step];
  return (
    <div
      role={URGENT_STEPS.includes(step) ? "alert" : undefined}
      data-slot="queue-lead"
      data-enter={replaces ? "" : undefined}
      className="space-y-2 pt-6 pb-2 text-center"
    >
      <EmptyArt kind={QUEUE_ART[step]} className="mx-auto h-39 w-52" />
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
          {hidden ?? t(guidance)}
        </p>
      )}
      {atRoom(turn) && (
        <p className="text-sm text-muted-foreground wrap-anywhere">{entry.challengeTitle}</p>
      )}
    </div>
  );
}

function WaitingRows({
  turns,
  href,
  note = null,
  led = false,
}: {
  turns: QueueTurn[];
  /** The lead above already names the list. */
  led?: boolean;
  href?: (turn: QueueTurn) => string;
  note?: string | null;
}) {
  const { t } = useLocale();
  const list = useRef<HTMLDivElement>(null);
  useTravel(list, turns.map(({ entry }) => entry.entryId).join());
  if (turns.length === 0) return null;
  return (
    <PageSection prominent namedBy={led ? "lead" : undefined} title={t("myQueue")}>
      <div ref={list}>
        <RowList>
          {turns.map((turn) => (
            <WaitingRow key={turn.entry.entryId} turn={turn} href={href?.(turn)} />
          ))}
        </RowList>
      </div>
      {note && (
        <p className={cn("type-meta pt-2 text-pretty", href && "px-(--row-inset)")}>{note}</p>
      )}
    </PageSection>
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
  const at = useWaitClock();
  const done = step === "done";
  const eta = done ? null : formatEtaLine(entry, at, t);
  const rooms = entry.rooms.map((room) => room.name).join(", ");
  const className = "flex min-w-0 items-start gap-4 py-3";
  const content = (
    <>
      {!entry.hidden && (
        <div className="w-16 shrink-0 text-center">
          {done ? (
            <CheckCircleIcon aria-hidden="true" className="mx-auto size-7 text-muted-foreground" />
          ) : (
            entry.position != null && (
              <p>
                <ChangingNumber value={entry.position} className="type-figure block" />{" "}
                <span className="type-meta">{t("queuePositionLabel")}</span>
              </p>
            )
          )}
        </div>
      )}
      <div className="min-w-0 flex-1 space-y-1 text-sm">
        <p className="font-medium wrap-anywhere">{entry.challengeTitle}</p>
        {href && <p className="text-muted-foreground wrap-anywhere">{entry.repoName}</p>}
        {step === "done" ? (
          <p>{t(QUEUE_STEP_NAME[step])}</p>
        ) : (
          step !== "waiting" && (
            <StatusBadge tone={TONE[step]}>{t(QUEUE_STEP_NAME[step])}</StatusBadge>
          )
        )}
        {href && step === "getReady" && <p className="text-pretty">{t("queueStepGetReadyHint")}</p>}
        {eta && (
          <p className="flex items-center gap-1 tabular-nums">
            <ClockIcon aria-hidden="true" className="size-4 shrink-0" />
            {eta}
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
    <div data-travels={entry.entryId} className={cn("list-row", !href && "px-0")}>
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
  const turns = useMyQueue({ enabled: true, projectId });
  const calls = turns.filter(atRoom);
  const leads = calls.length > 0 ? calls : turns.slice(0, 1);
  // Until the places show, a row under the lead would only repeat the project's challenge.
  const rows = turns.filter((turn) => !atRoom(turn) && (calls.length > 0 || !turn.entry.hidden));
  const hidden = useHiddenText(rows);
  // Without a call the lead already says it.
  const note = calls.length > 0 ? hidden : null;
  const steps = leads.map((turn) => `${turn.entry.entryId}-${turn.step}`).join();
  const [firstSteps, setFirstSteps] = useState<string | null>(null);
  if (firstSteps === null && steps) setFirstSteps(steps);
  return (
    <>
      {leads.length === 0 && children}
      {leads.map((turn) => (
        <QueueLead
          key={`${turn.entry.entryId}-${turn.step}`}
          turn={turn}
          replaces={firstSteps !== null && steps !== firstSteps}
        />
      ))}
      <WaitingRows turns={rows} note={note} led={calls.length === 0} />
    </>
  );
}

/** H38: on Home a call is already the first thing to do, so only the waiting is listed. */
export function HomeQueue() {
  const { me } = useSessionContext();
  const turns = useMyQueue({ enabled: me?.hasProject ?? false });
  const rows = turns.filter((turn) => !atRoom(turn) && turn.step !== "done");
  const note = useHiddenText(rows);
  return (
    <WaitingRows turns={rows} note={note} href={({ entry }) => `/my-project/${entry.repoId}`} />
  );
}
