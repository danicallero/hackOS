import { type QueueEntry, withReadAt } from "@hackos/shared/queue-ladder";
import { useCallback } from "react";
import { apiFetch } from "./api";
import { useMeContext } from "./me-context";
import { useCachedApi } from "./use-cached-api";

export type MyQueue = ReturnType<typeof useMyQueue>;

/** H38: the queues of the person's teams. The last answer stays on the device. */
export function useMyQueue() {
  const { me } = useMeContext();
  const fetchQueue = useCallback(async () => {
    const entries = await apiFetch<QueueEntry[]>("/api/queue/me");
    return Array.isArray(entries) ? withReadAt(entries) : [];
  }, []);
  return useCachedApi(`user:${me?.id ?? "unknown"}:queue`, fetchQueue, {
    enabled: me !== null,
    backgroundRevalidationMs: 0,
    cacheFirst: true,
  });
}
