"use client";

import { EVENTS, REALTIME_SCOPES } from "@hackos/shared/events";
import { useCallback, useEffect } from "react";
import { notificationsApi } from "@/lib/notifications";
import { useLiveQuery } from "./use-live-query";

const PERSONAL_STREAM = REALTIME_SCOPES.PERSONAL;

/**
 * Marking a notification read sends no SSE event, so this window event tells other
 * mounted consumers to refetch.
 */
const NOTIFICATIONS_READ_EVENT = "hackos:notifications-read";

export function notifyNotificationsRead(): void {
  window.dispatchEvent(new Event(NOTIFICATIONS_READ_EVENT));
}

/** H50/H51. */
export function useUnreadCount(enabled = true): number {
  const fetcher = useCallback(
    () => notificationsApi.listInbox({ unread: true, limit: 1, offset: 0 }),
    [],
  );
  const { data, refetch } = useLiveQuery(fetcher, PERSONAL_STREAM, [EVENTS.USER_NOTIFICATION], {
    enabled,
    resourceKey: ["notifications", "unread-count"],
  });

  useEffect(() => {
    const handleNotificationsRead = () => refetch("manual");
    window.addEventListener(NOTIFICATIONS_READ_EVENT, handleNotificationsRead);
    return () => window.removeEventListener(NOTIFICATIONS_READ_EVENT, handleNotificationsRead);
  }, [refetch]);

  return data?.total ?? 0;
}
