import { Redirect, useLocalSearchParams } from "expo-router";
import { NotificationCategoryScreen } from "@/components/notification-settings-screen";

/**
 * H51/H59: activity reminders. The other types keep their channels in a menu on Notifications
 * itself, so an older link to one of them lands there.
 */
export default function NotificationCategoryRoute() {
  const { category = "" } = useLocalSearchParams<{ category: string }>();
  if (category !== "schedule") return <Redirect href="/others/notification-settings" />;
  return <NotificationCategoryScreen />;
}
