import * as Notifications from "expo-notifications";
import { apiFetch } from "./api";
import {
  getRegisteredPushToken,
  notificationPermission,
  registerForPushNotifications,
} from "./push";
import { notifySignOut } from "./sign-out-events";

jest.mock("expo-constants", () => ({ __esModule: true, default: { expoConfig: null } }));
jest.mock("expo-notifications", () => ({
  getPermissionsAsync: jest.fn(async () => ({ status: "granted" })),
  requestPermissionsAsync: jest.fn(),
  getExpoPushTokenAsync: jest.fn(),
}));
jest.mock("./api", () => ({
  apiFetch: jest.fn(async () => ({})),
  getCurrentSessionCookie: () => "session=1",
}));

const permission = jest.mocked(Notifications.getPermissionsAsync);
const token = jest.mocked(Notifications.getExpoPushTokenAsync);

describe("push registration (H51, #1965)", () => {
  beforeEach(() => {
    jest.useFakeTimers();
    jest.clearAllMocks();
  });
  afterEach(async () => {
    await notifySignOut();
    jest.useRealTimers();
  });

  it("stops waiting for a phone that never gives its token, and registers the next time", async () => {
    token.mockReturnValueOnce(new Promise(() => undefined));
    const first = registerForPushNotifications(7).then(
      () => "registered",
      () => "gave up",
    );
    token.mockResolvedValueOnce({ data: "ExponentPushToken[x]", type: "expo" });
    const second = registerForPushNotifications(7);
    await jest.advanceTimersByTimeAsync(10_000);
    await expect(first).resolves.toBe("gave up");
    await second;
    expect(apiFetch).toHaveBeenCalledTimes(1);
  });

  it.each([
    ["refused", "denied", { prompt: true }],
    ["not asked yet", "undetermined", {}],
  ])("does not register a phone whose permission is %s", async (_name, status, options) => {
    permission.mockResolvedValueOnce({ status } as never);
    await registerForPushNotifications(7, options);
    expect(Notifications.requestPermissionsAsync).not.toHaveBeenCalled();
    expect(token).not.toHaveBeenCalled();
    expect(apiFetch).not.toHaveBeenCalled();
  });

  it("asks once when told to, and registers on a yes", async () => {
    permission.mockResolvedValueOnce({ status: "undetermined" } as never);
    jest
      .mocked(Notifications.requestPermissionsAsync)
      .mockResolvedValueOnce({ status: "granted" } as never);
    token.mockResolvedValueOnce({ data: "ExponentPushToken[x]", type: "expo" });
    await registerForPushNotifications(7, { prompt: true });
    expect(getRegisteredPushToken(7)).toBe("ExponentPushToken[x]");
  });

  it("asks a second time only from a button, and only where the system allows it", async () => {
    const ask = jest.mocked(Notifications.requestPermissionsAsync);
    ask.mockResolvedValue({ status: "denied" } as never);
    const refused = (canAskAgain: boolean) =>
      permission.mockResolvedValueOnce({ status: "denied", canAskAgain } as never);
    refused(true);
    await notificationPermission({ prompt: true });
    refused(false);
    await notificationPermission({ prompt: "again" });
    expect(ask).not.toHaveBeenCalled();
    refused(true);
    await notificationPermission({ prompt: "again" });
    expect(ask).toHaveBeenCalledTimes(1);
  });

  it("registers the same phone once, again for another account, and removes it at sign-out", async () => {
    token.mockResolvedValue({ data: "ExponentPushToken[x]", type: "expo" });
    await registerForPushNotifications(7);
    await registerForPushNotifications(7);
    expect(apiFetch).toHaveBeenCalledTimes(1);
    await registerForPushNotifications(8);
    expect(apiFetch).toHaveBeenCalledTimes(2);
    expect(getRegisteredPushToken(7)).toBeNull();

    await notifySignOut();
    expect(apiFetch).toHaveBeenLastCalledWith("/api/me/push-tokens/unregister", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ token: "ExponentPushToken[x]" }),
      sessionCookie: "session=1",
    });
    expect(getRegisteredPushToken(8)).toBeNull();

    await notifySignOut();
    expect(apiFetch).toHaveBeenCalledTimes(3);
  });
});
