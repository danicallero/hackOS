import "./env.js";
import { beforeEach, describe, expect, it, vi } from "vitest";

/** #966 Android Live Update delivery maps Expo tickets to send results. */

const expo = vi.hoisted(() => ({ post: vi.fn() }));

vi.mock("../../src/modules/notifications/channels/push.js", () => ({
  postExpoPushMessages: expo.post,
}));

const message = { v: 1 } as never;

beforeEach(() => expo.post.mockReset());

describe("expoAndroidTransport", () => {
  it("sends a high-priority data-only push and reports ok", async () => {
    const { expoAndroidTransport } = await import("../../src/modules/live-activities/android.js");
    expo.post.mockResolvedValue([{ status: "ok" }]);
    await expect(expoAndroidTransport.send("ExponentPushToken[x]", message)).resolves.toBe("ok");
    expect(expo.post).toHaveBeenCalledWith(
      [{ to: "ExponentPushToken[x]", data: message, priority: "high" }],
      { category: "live-activity" },
    );
  });

  it("reports gone when the device is no longer registered", async () => {
    const { expoAndroidTransport } = await import("../../src/modules/live-activities/android.js");
    expo.post.mockResolvedValue([{ status: "error", details: { error: "DeviceNotRegistered" } }]);
    await expect(expoAndroidTransport.send("t", message)).resolves.toBe("gone");
  });

  it("reports error for any other failure or a missing ticket", async () => {
    const { expoAndroidTransport } = await import("../../src/modules/live-activities/android.js");
    expo.post.mockResolvedValueOnce([
      { status: "error", details: { error: "MessageRateExceeded" } },
    ]);
    await expect(expoAndroidTransport.send("t", message)).resolves.toBe("error");
    expo.post.mockResolvedValueOnce([]);
    await expect(expoAndroidTransport.send("t", message)).resolves.toBe("error");
  });
});
