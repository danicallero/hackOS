import type { AndroidLiveUpdateMessage } from "@hackos/shared/live-activities";
import { postExpoPushMessages } from "../notifications/channels/push.js";

/**
 * #966, H38: data-only push (no title) so it reaches the app's background task, not the tray.
 */

export type AndroidSendResult = "ok" | "gone" | "error";

export interface AndroidLiveUpdateTransport {
  send(token: string, message: AndroidLiveUpdateMessage): Promise<AndroidSendResult>;
}

export const expoAndroidTransport: AndroidLiveUpdateTransport = {
  async send(token, message) {
    const [ticket] = await postExpoPushMessages(
      [
        {
          to: token,
          data: message as unknown as Record<string, unknown>,
          priority: "high",
        },
      ],
      { category: "live-activity" },
    );
    if (ticket?.status === "ok") return "ok";
    return ticket?.details?.error === "DeviceNotRegistered" ? "gone" : "error";
  },
};
