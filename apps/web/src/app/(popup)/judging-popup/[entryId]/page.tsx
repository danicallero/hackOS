"use client";

import { CAPABILITIES } from "@hackos/shared/capabilities";
import { EVENTS, REALTIME_SCOPES } from "@hackos/shared/events";
import { useParams, useSearchParams } from "next/navigation";
import { Suspense, useState } from "react";
import { ReviewForm } from "@/app/(app)/judging/review-form";
import { EmptyState } from "@/components/common/empty-state";
import { FullPageSpinner } from "@/components/layout/full-page-spinner";
import { useLiveQuery } from "@/hooks/use-live-query";
import { apiErrorText } from "@/lib/api-error-text";
import { useLocale } from "@/lib/i18n";
import { entryAction, getRoomView, type QueueEntry, type RoomView } from "@/lib/queue";
import { useSessionContext } from "@/lib/session";
import { toast } from "@/lib/toast";

function JudgingPopupInner() {
  const { t } = useLocale();
  const openedId = Number(useParams<{ entryId: string }>().entryId);
  const roomId = Number(useSearchParams().get("roomId")) || null;
  const { can, me } = useSessionContext();
  // H40: a company's judge may hold no capability.
  const canJudge = can(CAPABILITIES.JUDGE_PANEL) || Boolean(me?.isSponsorRep);
  // Live, so the window knows when the presentation starts and ends (H32, H36).
  const view = useLiveQuery<RoomView>(
    (signal) => getRoomView(Number(roomId), signal),
    REALTIME_SCOPES.QUEUE,
    [EVENTS.QUEUE_ENTRY_CHANGED, EVENTS.QUEUE_ROOM_CHANGED],
    {
      enabled: roomId !== null,
      queryKey: [roomId],
      resourceKey: ["judging-popup", roomId],
      identityKey: me?.id ?? null,
    },
  );
  const [starting, setStarting] = useState(false);

  // H36: a team that comes in takes every judge of the room to it.
  const inRoomId = view.data?.active?.id ?? null;
  const [shown, setShown] = useState<{ entryId: number; inRoom: number | null } | null>(null);
  if (view.data && inRoomId !== (shown ? shown.inRoom : undefined))
    setShown({
      entryId: shown ? (inRoomId ?? shown.entryId) : openedId,
      inRoom: inRoomId,
    });
  const entryId = shown?.entryId ?? openedId;

  if (roomId !== null && view.loading && !view.data) return <FullPageSpinner />;
  const entry: QueueEntry | undefined = [
    view.data?.active,
    ...(view.data?.called ?? []),
    ...(view.data?.evaluated ?? []),
  ].find((candidate): candidate is QueueEntry => candidate?.id === entryId);
  if (!view.data || !entry)
    return (
      <div className="flex min-h-dvh items-center justify-center p-4 text-center">
        <EmptyState art="clock" inline title={t("noActiveEvaluation")} />
      </div>
    );
  const start = async () => {
    setStarting(true);
    try {
      await entryAction(entryId, "start");
      await view.refetch();
    } catch (err) {
      toast.error(apiErrorText(err, t, t("queueActionFailed")), { compactTitle: t("judging") });
    } finally {
      setStarting(false);
    }
  };
  return (
    <ReviewForm
      key={entry.id}
      entry={entry}
      challenge={null}
      panel={view.data.challenge?.judging_panel_criteria ?? null}
      roomId={roomId}
      scorerId={view.data.scorer?.id}
      canJudge={canJudge && entry.status !== "called"}
      starting={starting}
      onStart={start}
    />
  );
}

export default function JudgingPopupPage() {
  return (
    <Suspense>
      <JudgingPopupInner />
    </Suspense>
  );
}
