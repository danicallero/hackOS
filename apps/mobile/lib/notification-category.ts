import type { OptionalCategory } from "@hackos/shared/notification-channels";
import type { MessageKey, useLocale } from "./i18n";

export type NotificationCategory = OptionalCategory | "queue" | "queue.staff";

const TITLE = {
  announcements: "notificationsAnnouncements",
  application: "notificationsApplications",
  project: "notificationsProjectInvites",
  schedule: "notificationsActivityReminders",
  challenge: "notificationsChallenges",
  helpdesk: "helpDesk",
  campaigns: "campaigns",
  queue: "queueCalls",
  "queue.staff": "notificationsQueueStaff",
} as const satisfies Record<NotificationCategory, MessageKey>;

export const isNotificationCategory = (value: string): value is NotificationCategory =>
  value in TITLE;

/** H51: the name of a category in the settings, and of its notices without a subject. */
export function categoryTitle(
  category: NotificationCategory,
  t: ReturnType<typeof useLocale>["t"],
): string {
  return t(TITLE[category]);
}
