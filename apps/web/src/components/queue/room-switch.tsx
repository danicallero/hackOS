"use client";

import { useState } from "react";
import { AlertModal } from "@/components/common/alert-modal";
import { useLocale } from "@/lib/i18n";
import { pauseRoom, resumeRoom } from "@/lib/queue";
import { showErrorToast, toast } from "@/lib/toast";

/** H35: pausing sends the teams at the door back to the queue, so it asks first. */
export function PauseRoomModal({
  open,
  room,
  onOpenChange,
  onConfirm,
}: {
  open: boolean;
  /** Its name, where there are others to confuse it with. */
  room?: string;
  onOpenChange: (open: boolean) => void;
  onConfirm: () => void;
}) {
  const { t } = useLocale();
  return (
    <AlertModal
      open={open}
      onOpenChange={onOpenChange}
      title={room ? t("pauseRoomQuestion", { room }) : t("pauseRoomTitle")}
      description={t("pauseRoomDescription")}
      cancelLabel={t("cancel")}
      confirmLabel={t("pauseRoom")}
      warning
      autoClose
      onConfirm={onConfirm}
    />
  );
}

/** H35: pauses or resumes one room of a list. Render `question` once beside the list. */
export function useRoomSwitch(onChanged: () => void) {
  const { t } = useLocale();
  const [asking, setAsking] = useState(false);
  const [roomToPause, setRoomToPause] = useState<{ id: number; name: string } | null>(null);
  const [busyRoomId, setBusyRoomId] = useState<number | null>(null);

  async function change(roomId: number, paused: boolean) {
    setBusyRoomId(roomId);
    try {
      await (paused ? pauseRoom : resumeRoom)(roomId);
      toast.success(t(paused ? "roomPaused" : "roomResumed"));
      onChanged();
    } catch (error) {
      showErrorToast(error, t("tryAgain"), {
        compactTitle: t(paused ? "pauseRoom" : "resumeRoom"),
      });
    } finally {
      setBusyRoomId(null);
    }
  }

  return {
    busyRoomId,
    switchRoom: (room: { id: number; name: string }, isPaused: boolean) => {
      if (isPaused) return void change(room.id, false);
      setRoomToPause(room);
      setAsking(true);
    },
    question: (
      <PauseRoomModal
        open={asking}
        room={roomToPause?.name}
        onOpenChange={setAsking}
        onConfirm={() => roomToPause && void change(roomToPause.id, true)}
      />
    ),
  };
}
