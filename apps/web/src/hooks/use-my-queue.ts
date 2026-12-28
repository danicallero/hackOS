"use client";

import { EVENTS, REALTIME_SCOPES } from "@hackos/shared/events";
import { resolveRoom } from "@hackos/shared/localized-text";
import {
  compareQueueEntries,
  type QueueEntry,
  type QueueStep,
  queueStepOf,
  withReadAt,
} from "@hackos/shared/queue-ladder";
import { useMemo } from "react";
import { useLiveQuery } from "@/hooks/use-live-query";
import { api } from "@/lib/api";
import { useLocale } from "@/lib/i18n";

export interface QueueTurn {
  step: QueueStep;
  entry: QueueEntry;
}

/** H38: the signed-in person's queues, most urgent first, with the same steps as the app. */
export function useMyQueue({ enabled, projectId }: { enabled: boolean; projectId?: number }) {
  const { language } = useLocale();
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
    { resourceKey: ["my-queue"], enabled },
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
          step: queueStepOf(entry),
        }))
        .sort(compareQueueEntries),
    [data, language, projectId],
  );
}
