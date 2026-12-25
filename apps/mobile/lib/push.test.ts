import * as Notifications from "expo-notifications";
import { apiFetch } from "./api";
import { registerForPushNotifications } from "./push";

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

const token = jest.mocked(Notifications.getExpoPushTokenAsync);

describe("push registration (H51, #1965)", () => {
  beforeEach(() => jest.useFakeTimers());
  afterEach(() => jest.useRealTimers());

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
});
