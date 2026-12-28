import { usePathname, useRootNavigationState } from "expo-router";
import { useEffect, useState } from "react";
import { useMeContext } from "@/lib/me-context";
import { notificationHref } from "@/lib/notification-item";
import { setupNotificationListeners, type TappedNotification } from "@/lib/notifications-setup";
import { openInbox, openNotification } from "@/lib/open-notification";

/**
 * H51: takes the person to what a tapped push is about. A tap that opened the app waits for the
 * account, whose permissions decide which pages there are, and for the opening page to have sent the
 * app to its first tab, which would otherwise replace the page just opened.
 */
export function NotificationTaps({ authenticated }: { authenticated: boolean }) {
  const { me } = useMeContext();
  const navigationState = useRootNavigationState();
  const opening = usePathname() === "/";
  const [tapped, setTapped] = useState<TappedNotification | null>(null);
  const capabilities = me?.capabilities;
  const ready = authenticated && Boolean(navigationState?.key) && !opening;

  useEffect(() => setupNotificationListeners(setTapped), []);

  useEffect(() => {
    if (!tapped || !ready || !capabilities) return;
    setTapped(null);
    const href = notificationHref(tapped, capabilities);
    if (href) openNotification(href);
    else openInbox();
  }, [tapped, ready, capabilities]);

  return null;
}
