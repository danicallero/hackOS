import { usePathname, useRootNavigationState } from "expo-router";
import { useCallback, useEffect, useState } from "react";
import { useMeContext } from "@/lib/me-context";
import { notificationHref } from "@/lib/notification-item";
import { setupNotificationListeners, type TappedNotification } from "@/lib/notifications-setup";
import { openInbox, openNotification } from "@/lib/open-notification";

/**
 * H51: the push tapped last and not opened yet. Held above `MeProvider`, which mounts everything
 * under it again when the account arrives: a tap that opened the app comes before that.
 */
export function useNotificationTap() {
  const [tapped, setTapped] = useState<TappedNotification | null>(null);
  useEffect(() => setupNotificationListeners(setTapped), []);
  const onOpened = useCallback(() => setTapped(null), []);
  return { tapped, onOpened };
}

/**
 * H51: takes the person to what a tapped push is about. A tap that opened the app waits for the
 * account, whose permissions decide which pages there are, and for the opening page to have sent the
 * app to its first tab, which would otherwise replace the page just opened.
 */
export function NotificationTaps({
  authenticated,
  tapped,
  onOpened,
}: { authenticated: boolean } & ReturnType<typeof useNotificationTap>) {
  const { me } = useMeContext();
  const navigationState = useRootNavigationState();
  const opening = usePathname() === "/";
  const capabilities = me?.capabilities;
  const ready = authenticated && Boolean(navigationState?.key) && !opening;

  useEffect(() => {
    if (!tapped || !ready || !capabilities) return;
    onOpened();
    const href = notificationHref(tapped, capabilities);
    if (href) openNotification(href);
    else openInbox();
  }, [tapped, onOpened, ready, capabilities]);

  return null;
}
