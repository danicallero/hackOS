type Data = Record<string, unknown>;
type Listener = (event: unknown) => void;
const mockListeners: { received?: Listener; responded?: Listener } = {};
const mockLast = jest.fn();
const mockLivePush = jest.fn();
const mockRemove = jest.fn();
const mockClear = jest.fn();

jest.mock("expo-notifications", () => ({
  setNotificationHandler: jest.fn(),
  addNotificationReceivedListener: (listener: Listener) => {
    mockListeners.received = listener;
    return { remove: mockRemove };
  },
  addNotificationResponseReceivedListener: (listener: Listener) => {
    mockListeners.responded = listener;
    return { remove: mockRemove };
  },
  getLastNotificationResponseAsync: () => mockLast(),
  clearLastNotificationResponse: () => mockClear(),
}));
jest.mock("./live-activities/background-task", () => ({
  handleLiveUpdatePayload: async () => undefined,
}));
jest.mock("./live-activities/push-refresh", () => ({
  notifyLiveActivityPush: (data: unknown) => mockLivePush(data),
}));

import * as Notifications from "expo-notifications";
import { openedAtDestination, resetLaunchDestination } from "./launch-destination";
import { subscribeToCategory } from "./notification-events";
import { setupNotificationListeners } from "./notifications-setup";

const handler = jest.mocked(Notifications.setNotificationHandler).mock.calls[0]?.[0];
const event = (data?: Data) => ({ request: { content: { data } } });
const tapped = (data?: Data) => ({ notification: event(data) });
const onTap = jest.fn();

beforeEach(() => {
  for (const mock of [onTap, mockLivePush, mockRemove, mockClear]) mock.mockReset();
  mockLast.mockReset().mockResolvedValue(null);
  resetLaunchDestination();
});

describe("tapping a notification (H29, H51, H64)", () => {
  it("hands over its category and data", () => {
    setupNotificationListeners(onTap);
    const data = { category: "helpdesk", template: "helpdesk.request", requestId: 12 };
    mockListeners.responded?.(tapped(data));
    expect(onTap.mock.calls).toEqual([[{ category: "helpdesk", payload: data }]]);
    expect(openedAtDestination()).toBe(true);
  });

  it("leads nowhere without data", () => {
    setupNotificationListeners(onTap);
    mockListeners.responded?.(tapped(undefined));
    expect(onTap).not.toHaveBeenCalled();
  });

  it("follows the tap that opened the app", async () => {
    mockLast.mockResolvedValueOnce(tapped({ category: "queue" }));
    setupNotificationListeners(onTap);
    await Promise.resolve();
    expect(onTap).toHaveBeenCalledTimes(1);
  });

  it("forgets a tap once followed, so the next launch does not repeat it (H55)", () => {
    setupNotificationListeners(onTap);
    mockListeners.responded?.(tapped({ category: "queue" }));
    expect(mockClear).toHaveBeenCalledTimes(1);
  });
});

it("a notification that arrives refreshes its screen and moves nobody (H51)", () => {
  const refresh = jest.fn();
  const stop = subscribeToCategory("queue", refresh);
  setupNotificationListeners(onTap);
  mockListeners.received?.(event({ category: "queue" }));
  stop();
  expect(refresh).toHaveBeenCalledTimes(1);
  expect(mockLivePush).toHaveBeenCalledWith({ category: "queue" });
  expect(onTap).not.toHaveBeenCalled();
  expect(openedAtDestination()).toBe(false);
});

it("shows and sounds a notification while the app is open (H29)", async () => {
  await expect(handler?.handleNotification({} as never)).resolves.toEqual({
    shouldShowBanner: true,
    shouldShowList: true,
    shouldPlaySound: true,
    shouldSetBadge: false,
  });
});

it("stops listening when asked to", () => {
  setupNotificationListeners(onTap)();
  expect(mockRemove).toHaveBeenCalledTimes(2);
});
