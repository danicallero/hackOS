"use client";

import { EVENTS, REALTIME_SCOPES, type SseEnvelope } from "@hackos/shared/events";
import { resolveRoom } from "@hackos/shared/localized-text";
import {
  compareQueueEntries,
  type QueueEntry,
  type QueueStep,
  queueStepOf,
  withReadAt,
} from "@hackos/shared/queue-ladder";
import { useMemo, useState } from "react";
import { useLiveQuery } from "@/hooks/use-live-query";
import { api } from "@/lib/api";
import { useLocale } from "@/lib/i18n";

export interface QueueTurn {
  step: QueueStep;
  entry: QueueEntry;
}

/** H31, H38: only pushes carry these two, so they last as long as the page. */
type Signal = "precalled" | "enterNotified";

function signalOf(event: SseEnvelope): Signal | null {
  if (event.type === EVENTS.USER_QUEUE_PRECALL) return "precalled";
  const { type } = event.data as { type?: string };
  return event.type === EVENTS.USER_NOTIFICATION && type === "notify_enter"
    ? "enterNotified"
    : null;
}

/** H38: the signed-in person's queues, most urgent first, with the same steps as the app. */
export function useMyQueue({ enabled, projectId }: { enabled: boolean; projectId?: number }) {
  const { language } = useLocale();
  const [signals, setSignals] = useState<Record<number, Signal | null>>({});
  const { data } = useLiveQuery(
    async (signal) => {
      const entries = await api.get<QueueEntry[]>("/api/queue/me", { signal });
      return Array.isArray(entries) ? withReadAt(entries) : [];
    },
    REALTIME_SCOPES.PERSONAL,
    [
      EVENTS.USER_QUEUE_PRECALL,
      EVENTS.USER_QUEUE_CALLED,
      EVENTS.USER_QUEUE_CHANGED,
      EVENTS.USER_NOTIFICATION,
    ],
    {
      resourceKey: ["my-queue"],
      enabled,
      onEvent: (event) => {
        const { entryId } = (event.data ?? {}) as { entryId?: number };
        if (entryId === undefined) return;
        const signal = signalOf(event);
        if (signal || event.type === EVENTS.USER_QUEUE_CALLED)
          setSignals((current) => ({ ...current, [entryId]: signal }));
      },
    },
  );
  return useMemo<QueueTurn[]>(
    () =>
      (data ?? [])
        .filter((entry) => projectId === undefined || entry.repoId === projectId)
        .map((entry) => ({
          entry: {
            ...entry,
            room: entry.room && resolveRoom(entry.room, language),
            rooms: entry.rooms.map((room) => resolveRoom(room, language)),
          },
          step: queueStepOf(entry.status, {
            precalled: signals[entry.entryId] === "precalled",
            enterNotified: signals[entry.entryId] === "enterNotified",
          }),
        }))
        .sort(compareQueueEntries),
    [data, language, projectId, signals],
  );
}
