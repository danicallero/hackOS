import { router } from "expo-router";
import type { notificationHref } from "./notification-item";
import { openTabRoot } from "./open-tab-root";

const TAB_ROOTS = ["/(tabs)/queue", "/(tabs)/others/queue"];

/** H50, H55: a page inside a tab keeps that tab's first page under it, so there is a way back. */
export function openNotification(href: NonNullable<ReturnType<typeof notificationHref>>): void {
  if (TAB_ROOTS.includes(href.pathname)) openTabRoot(href);
  else router.navigate(href, { withAnchor: true });
}

/** H51: for a push that is read in the inbox. */
export function openInbox(): void {
  router.navigate("/(tabs)/schedule/alerts", { withAnchor: true });
}
