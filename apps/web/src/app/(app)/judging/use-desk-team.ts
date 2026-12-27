"use client";

import { useState } from "react";
import type { QueueEntry, RoomView } from "@/lib/queue";
import type { DeskTab } from "./team-page";

/**
 * H36: the team whose page the desk shows. One that comes in takes every judge of the room to it,
 * also from a page opened by hand. A room left empty changes nothing, so nothing closes under a
 * judge who is typing.
 */
export function useDeskTeam(view: RoomView | null | undefined) {
  const inRoom = view?.active ?? null;
  const [desk, setDesk] = useState<{
    opened: QueueEntry | null;
    last: number | null;
    inRoom: number | null;
    /** `null` until the judge chooses one for this team. */
    tab: DeskTab | null;
  }>({ opened: null, last: null, inRoom: null, tab: null });
  const inRoomId = inRoom?.id ?? null;
  if (view && inRoomId !== desk.inRoom)
    setDesk(
      inRoomId === null
        ? { ...desk, inRoom: null }
        : { opened: null, last: inRoomId, inRoom: inRoomId, tab: null },
    );
  const evaluated = view?.evaluated ?? [];
  const coming = [...(view?.called ?? []), ...(view?.next ?? [])];
  const listed = [...(inRoom ? [inRoom] : []), ...evaluated, ...coming];
  const { opened } = desk;
  /** Who has just presented, until the next one comes in. */
  const ended = inRoom ? null : (evaluated.find((entry) => entry.id === desk.last) ?? null);
  const shown =
    listed.find((entry) => entry.id === opened?.id) ??
    // Search also opens evaluations of other rooms, which this one does not list.
    (opened?.status === "completed" ? opened : null) ??
    inRoom ??
    ended ??
    coming[0] ??
    null;
  /** `null` goes back to the team in the room. */
  const open = (entry: QueueEntry | null, tab: DeskTab | null) =>
    setDesk((current) => ({
      ...current,
      opened: entry,
      last: entry ? current.last : inRoomId,
      tab,
    }));
  const setTab = (tab: DeskTab) => setDesk((current) => ({ ...current, tab }));
  return { shown, ended, open, tab: desk.tab, setTab };
}
