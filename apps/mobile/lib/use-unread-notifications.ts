import { EVENTS } from "@hackos/shared/events";
import { useEffect, useState } from "react";
import { AppState } from "react-native";

import { apiFetch } from "./api";
import { useMeContext } from "./me-context";
import { subscribeToNotificationChanges } from "./notification-events";
import { subscribeToServerEvent } from "./server-events";

interface UnreadInboxResponse {
  total: number;
}

/**
 * H51: the server's unread inbox total for the Schedule bell. Refreshes on
 * inbox changes made in the app, on the personal realtime stream, and on
 * foreground.
 */
export function useUnreadNotificationCount(): number {
  const { me } = useMeContext();
  const [count, setCount] = useState(0);

  const userId = me?.id ?? null;

  useEffect(() => {
    setCount(0);
    if (userId === null) return;
    let current = true;
    const refresh = async () => {
      try {
        const inbox = await apiFetch<UnreadInboxResponse>(
          "/api/me/notifications?unread=true&limit=1&offset=0",
        );
        if (current) setCount(inbox.total);
      } catch {
        // The badge has no room for an error; the inbox it opens shows the failed read.
      }
    };
    void refresh();
    const unsubscribeChanges = subscribeToNotificationChanges(() => void refresh());
    const unsubscribeServer = subscribeToServerEvent(EVENTS.USER_NOTIFICATION, () => {
      void refresh();
    });
    const appStateSubscription = AppState.addEventListener("change", (state) => {
      if (state === "active") void refresh();
    });
    return () => {
      current = false;
      unsubscribeChanges();
      unsubscribeServer();
      appStateSubscription.remove();
    };
  }, [userId]);

  return count;
}
