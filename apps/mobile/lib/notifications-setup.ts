import * as Notifications from "expo-notifications";
import { Platform } from "react-native";
import { noteOpenedNotification } from "./launch-destination";
import { handleLiveUpdatePayload } from "./live-activities/background-task";
import { notifyLiveActivityPush } from "./live-activities/push-refresh";
import { emitCategory } from "./notification-events";

/**
 * Show notifications while the app is foregrounded too — Expo's default
 * handler suppresses the banner/sound whenever the app already has focus,
 * which would make a queue call silent for anyone with the app open.
 */
Notifications.setNotificationHandler({
  handleNotification: async () => ({
    shouldShowBanner: true,
    shouldShowList: true,
    shouldPlaySound: true,
    shouldSetBadge: false,
  }),
});

if (Platform.OS === "android") {
  // `sound` here isn't a magic passthrough to the system default like on
  // iOS — expo-notifications looks it up as a bundled raw resource name
  // (registered via the expo-notifications config plugin's `sounds` array),
  // and a literal `"default"` with no matching resource throws "Custom
  // sound 'default' not found in native app". Omitting `sound` entirely
  // uses the channel's actual system default sound.
  void Notifications.setNotificationChannelAsync("default", {
    name: "hackOS",
    importance: Notifications.AndroidImportance.HIGH,
  });
}

function categoryOf(data: Record<string, unknown> | undefined): string | undefined {
  const category = data?.category;
  return typeof category === "string" ? category : undefined;
}

/**
 * Wires the two Expo notification listeners once for the app's lifetime:
 * - received (foreground, or backgrounded-then-opened): re-emits the
 *   notification's `category` (apps/api/.../channels/push.ts data payload)
 *   on the local pub-sub so a mounted screen (queue.tsx) can refetch instead
 *   of waiting for its next poll.
 * - response (tap): same re-emit, plus navigates queue notifications to the
 *   queue tab — the one screen this phase actually deep-links.
 *
 * Also checks `getLastNotificationResponseAsync` for the cold-start case:
 * if the tap is what launched the app, it happened before these listeners
 * existed, so `addNotificationResponseReceivedListener` alone would miss it.
 *
 * Returns a cleanup function; call once from the root layout.
 */
export function setupNotificationListeners(
  navigateToQueue: () => void,
  navigateToHelpRequest?: (requestId: number) => void,
): () => void {
  const received = Notifications.addNotificationReceivedListener((event) => {
    // #966: an Android Live Update data push delivered while open renders
    // immediately (the background task handles the other states).
    if (Platform.OS === "android") {
      void handleLiveUpdatePayload(event.request.content.data).catch(() => undefined);
    }
    // #966: a queue or schedule push refreshes the Live Activities too.
    notifyLiveActivityPush(event.request.content.data);
    emitCategory(categoryOf(event.request.content.data));
  });

  const handleResponse = (data: Record<string, unknown> | undefined) => {
    noteOpenedNotification();
    const category = categoryOf(data);
    notifyLiveActivityPush(data);
    emitCategory(category);
    if (category?.startsWith("queue")) navigateToQueue();
    const requestId = Number(data?.requestId);
    if (category === "helpdesk" && Number.isSafeInteger(requestId) && requestId > 0)
      navigateToHelpRequest?.(requestId);
  };

  const responded = Notifications.addNotificationResponseReceivedListener((response) => {
    handleResponse(response.notification.request.content.data);
  });

  void Notifications.getLastNotificationResponseAsync().then((response) => {
    if (response) handleResponse(response.notification.request.content.data);
  });

  return () => {
    received.remove();
    responded.remove();
  };
}
