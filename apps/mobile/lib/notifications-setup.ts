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
 * `getLastNotificationResponseAsync` covers the cold start: the tap that launched the app happened
 * before these listeners existed.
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
    // The system keeps the last tap: left there, every later launch would follow it again.
    Notifications.clearLastNotificationResponse();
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
