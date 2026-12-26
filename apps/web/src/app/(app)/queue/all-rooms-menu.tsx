"use client";

import { PauseIcon } from "@phosphor-icons/react/dist/csr/Pause";
import { PlayIcon } from "@phosphor-icons/react/dist/csr/Play";
import { useRef, useState } from "react";
import { AlertModal } from "@/components/common/alert-modal";
import { MoreMenu } from "@/components/common/more-menu";
import { DropdownMenuItem } from "@/components/ui/dropdown-menu";
import type { MessageKey } from "@/lib/i18n";
import { useLocale } from "@/lib/i18n";
import { type RoomView, switchAllRooms } from "@/lib/queue";
import { showErrorToast, toast } from "@/lib/toast";

type Action = "pause" | "resume";

const TEXT = {
  pause: {
    all: "pauseAllRooms",
    title: ["pauseRoomsTitleOne", "pauseRoomsTitle"],
    description: "pauseRoomsDescription",
    done: ["roomsPausedOne", "roomsPaused"],
  },
  resume: {
    all: "resumeAllRooms",
    title: ["resumeRoomsTitleOne", "resumeRoomsTitle"],
    description: "resumeRoomsDescription",
    done: ["roomsResumedOne", "roomsResumed"],
  },
} satisfies Record<Action, Record<string, MessageKey | [MessageKey, MessageKey]>>;

/** H35 */
export function AllRoomsMenu({ rooms, onChanged }: { rooms: RoomView[]; onChanged: () => void }) {
  const { t } = useLocale();
  const [action, setAction] = useState<Action>("pause");
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  // One key per question asked, so confirming again after a lost answer is the same request.
  const key = useRef("");

  const paused = rooms.filter((view) => view.state?.is_paused ?? true).length;
  const changing = { pause: rooms.length - paused, resume: paused };
  const counted = ([one, other]: readonly [MessageKey, MessageKey], count: number) =>
    t(count === 1 ? one : other, { count });

  function ask(next: Action) {
    key.current = crypto.randomUUID();
    setAction(next);
    setOpen(true);
  }

  async function confirm() {
    setBusy(true);
    try {
      const { roomIds } = await switchAllRooms(action, key.current);
      toast.success(counted(TEXT[action].done, roomIds.length));
      setOpen(false);
      onChanged();
    } catch (error) {
      showErrorToast(error, t("tryAgain"), { compactTitle: t(TEXT[action].all) });
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <MoreMenu>
        <DropdownMenuItem disabled={changing.resume === 0} onSelect={() => ask("resume")}>
          <PlayIcon aria-hidden="true" />
          {t("resumeAllRooms")}
        </DropdownMenuItem>
        <DropdownMenuItem disabled={changing.pause === 0} onSelect={() => ask("pause")}>
          <PauseIcon aria-hidden="true" />
          {t("pauseAllRooms")}
        </DropdownMenuItem>
      </MoreMenu>
      <AlertModal
        open={open}
        onOpenChange={setOpen}
        title={counted(TEXT[action].title, changing[action])}
        description={t(TEXT[action].description)}
        cancelLabel={t("cancel")}
        confirmLabel={t(TEXT[action].all)}
        warning={action === "pause"}
        pending={busy}
        onConfirm={() => void confirm()}
      />
    </>
  );
}
