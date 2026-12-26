import { EVENTS } from "@hackos/shared/events";
import { useFocusEffect } from "expo-router";
import { useCallback } from "react";
import { subscribeToServerEvent } from "@/lib/server-events";

/** H38: reads the queues again when they change, the start of the judging included. */
export function useQueueChanges(load: (() => unknown) | null) {
  useFocusEffect(
    useCallback(() => {
      if (!load) return;
      const cleanups = [
        EVENTS.USER_QUEUE_CHANGED,
        EVENTS.USER_QUEUE_CALLED,
        EVENTS.REALTIME_RESYNC,
      ].map((event) => subscribeToServerEvent(event, () => void load()));
      return () => {
        for (const cleanup of cleanups) cleanup();
      };
    }, [load]),
  );
}
