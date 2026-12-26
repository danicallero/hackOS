import * as Notifications from "expo-notifications";
import { Platform } from "react-native";
import { apiFetch, getCurrentSessionCookie } from "./api";
import { readExpoPushToken } from "./expo-push-token";
import { jsonBody } from "./json-body";
import { setNotificationQuestionSettled } from "./notification-permission-gate";
import { registerSignOutListener } from "./sign-out-events";

type Prompt = boolean | "again";

let registeredToken: { token: string; userId: number; sessionCookie: string } | null = null;

export function getRegisteredPushToken(userId: number): string | null {
  return registeredToken?.userId === userId ? registeredToken.token : null;
}
let registration: Promise<void> = Promise.resolve();

/**
 * Queue calls are non-optional (H51). Callers must not block sign-in on this. Permission is asked
 * only with `prompt`, and `"again"` is for a button: Android may allow a second question.
 */
export async function registerForPushNotifications(
  userId: number,
  { prompt = false }: { prompt?: Prompt } = {},
): Promise<void> {
  if ((await notificationPermission({ prompt })).status !== "granted") return;
  // The turn passes on however the one before it ended.
  const turn = registration.catch(() => undefined).then(() => registerToken(userId));
  registration = turn;
  return turn;
}

export async function notificationPermission({ prompt }: { prompt: Prompt }) {
  try {
    const current = await Notifications.getPermissionsAsync();
    // Only the caller that has explained the prompt may raise it. Once refused, only a button may.
    const ask =
      prompt === "again"
        ? current.status !== "granted" && current.canAskAgain
        : prompt && current.status === "undetermined";
    return ask ? await Notifications.requestPermissionsAsync() : current;
  } finally {
    if (prompt) setNotificationQuestionSettled(true);
  }
}

async function registerToken(userId: number): Promise<void> {
  const token = await readExpoPushToken();

  if (registeredToken?.userId === userId && registeredToken.token === token) return;

  await apiFetch("/api/me/push-tokens", {
    method: "POST",
    ...jsonBody({
      token,
      platform: Platform.OS,
    }),
  });
  registeredToken = { token, userId, sessionCookie: getCurrentSessionCookie() };
}

/**
 * Sign-out removes this device's token so notices that default to email for
 * people without a device (queue calls above all) go back to email instead of
 * a phone nobody is signed in on. Goes out with the session that registered
 * it, before the sign-out flow revokes that session.
 */
registerSignOutListener(async () => {
  const current = registeredToken;
  registeredToken = null;
  if (!current) return;
  await apiFetch("/api/me/push-tokens/unregister", {
    method: "POST",
    ...jsonBody({ token: current.token }),
    ...(current.sessionCookie ? { sessionCookie: current.sessionCookie } : {}),
  }).catch(() => undefined);
});
