import { withRequestTimeout } from "@hackos/shared/request-timeout";
import Constants from "expo-constants";
import * as Notifications from "expo-notifications";

const TOKEN_TIMEOUT_MS = 10_000;

/** The system may never answer (no push service, a simulator), so the question has an end (H51). */
export function readExpoPushToken(): Promise<string> {
  const projectId = Constants.expoConfig?.extra?.eas?.projectId as string | undefined;
  return withRequestTimeout(TOKEN_TIMEOUT_MS, null, async () => {
    const { data } = await Notifications.getExpoPushTokenAsync(
      projectId ? { projectId } : undefined,
    );
    return data;
  });
}
