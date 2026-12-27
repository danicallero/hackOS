"use client";

import { useState } from "react";
import type { RoomView } from "@/lib/queue";

/**
 * H36: whose evaluation the desk shows. Ending a presentation leaves it open, also once it is
 * complete, so nothing closes under a judge who is typing. When the next team comes in the desk
 * moves on to it, unless the evaluation is not finished.
 */
export function useFollowedTeam(view: RoomView | null | undefined, canJudge: boolean) {
  const inRoom = view?.active ?? null;
  const [shown, setShown] = useState<{ followed: number | null; inRoom: number | null }>({
    followed: null,
    inRoom: null,
  });
  const left = canJudge
    ? view?.evaluated?.find((entry) => entry.id === shown.followed && entry.id !== inRoom?.id)
    : undefined;
  const nextTeamCameIn = inRoom !== null && inRoom.id !== shown.inRoom;
  const stays = left && !(nextTeamCameIn && left.review_status === "submitted");
  const followed = stays ? left : inRoom;
  const next = { followed: followed?.id ?? null, inRoom: inRoom?.id ?? null };
  if (view && (next.followed !== shown.followed || next.inRoom !== shown.inRoom)) setShown(next);
  const follow = (entryId: number | null) =>
    setShown((current) => ({ ...current, followed: entryId }));
  return { followed, follow };
}
