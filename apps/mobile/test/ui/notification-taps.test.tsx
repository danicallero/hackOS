import { act, render } from "@testing-library/react-native";
import type { TappedNotification } from "@/lib/notifications-setup";

let mockTap: (notification: TappedNotification) => void = () => {};
let mockPath = "/schedule";
let mockMe: { capabilities: string[] } | null = null;
const mockNavigate = jest.fn();
const mockOpenTabRoot = jest.fn();

jest.mock("expo-router", () => ({
  usePathname: () => mockPath,
  useRootNavigationState: () => ({ key: "root" }),
  router: { navigate: (...args: unknown[]) => mockNavigate(...args) },
}));
jest.mock("@/lib/me-context", () => ({ useMeContext: () => ({ me: mockMe }) }));
jest.mock("@/lib/open-tab-root", () => ({
  openTabRoot: (href: unknown) => mockOpenTabRoot(href),
}));
jest.mock("@/lib/notifications-setup", () => ({
  setupNotificationListeners: (onTap: typeof mockTap) => {
    mockTap = onTap;
    return () => {};
  },
}));

import { CAPABILITIES } from "@hackos/shared/capabilities";
import { NotificationTaps } from "@/components/notification-taps";

const tap = (category: string, payload: object = {}) =>
  act(async () => mockTap({ category, payload: { category, ...payload } }));

beforeEach(() => {
  mockPath = "/schedule";
  mockMe = { capabilities: [] };
  mockNavigate.mockReset();
  mockOpenTabRoot.mockReset();
});

describe("a tapped push (H51)", () => {
  it("opens what it is about, with its tab underneath", async () => {
    await render(<NotificationTaps authenticated />);
    await tap("helpdesk", { template: "helpdesk.request", requestId: 9 });
    expect(mockNavigate.mock.calls).toEqual([
      [{ pathname: "/help-desk/request/[id]", params: { id: "9" } }, { withAnchor: true }],
    ]);
  });

  it("opens the team for the queue's staff, not their own projects (H29)", async () => {
    mockMe = { capabilities: [CAPABILITIES.QUEUE_OPERATE] };
    await render(<NotificationTaps authenticated />);
    await tap("queue.staff", { template: "queue.staff.called", entryId: 4, roomId: 3 });
    expect(mockNavigate).toHaveBeenCalledWith(
      { pathname: "/(tabs)/others/team/[entryId]", params: { entryId: "4", roomId: "3" } },
      { withAnchor: true },
    );
    expect(mockOpenTabRoot).not.toHaveBeenCalled();
  });

  it("goes back to My queue instead of stacking another one (H55)", async () => {
    await render(<NotificationTaps authenticated />);
    await tap("queue", { template: "queue.called" });
    expect(mockOpenTabRoot).toHaveBeenCalledWith({ pathname: "/(tabs)/queue" });
    expect(mockNavigate).not.toHaveBeenCalled();
  });

  it("opens the inbox for a message that is read there", async () => {
    await render(<NotificationTaps authenticated />);
    await tap("announcements", { template: "generic", announcementId: 2 });
    expect(mockNavigate).toHaveBeenCalledWith("/(tabs)/schedule/alerts", { withAnchor: true });
  });

  it("waits, when it opened the app, for the account and the first tab", async () => {
    mockMe = null;
    mockPath = "/";
    const view = await render(<NotificationTaps authenticated />);
    await tap("queue", { template: "queue.enter" });
    mockMe = { capabilities: [CAPABILITIES.ACCREDIT_SCAN] };
    await view.rerender(<NotificationTaps authenticated />);
    expect(mockOpenTabRoot).not.toHaveBeenCalled();
    mockPath = "/schedule";
    await view.rerender(<NotificationTaps authenticated />);
    // The permissions it waited for say where this person has My queue.
    expect(mockOpenTabRoot.mock.calls).toEqual([[{ pathname: "/(tabs)/others/queue" }]]);
    await view.rerender(<NotificationTaps authenticated />);
    expect(mockOpenTabRoot).toHaveBeenCalledTimes(1);
  });

  it("waits for a signed-out person to sign in", async () => {
    const view = await render(<NotificationTaps authenticated={false} />);
    await tap("schedule:7");
    expect(mockNavigate).not.toHaveBeenCalled();
    await view.rerender(<NotificationTaps authenticated />);
    expect(mockNavigate).toHaveBeenCalledTimes(1);
  });
});
