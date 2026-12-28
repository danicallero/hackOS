import "./alerts-screen-mocks";
import { act, fireEvent, screen, waitFor } from "@testing-library/react-native";
import { AppState, Platform } from "react-native";

jest.mock("@/lib/use-cached-api", () => require("./alerts-screen-mocks").uncachedApi());

import NotificationsScreen from "@/components/alerts-screen";
import { mockApiFetch, mockSwipeable, notification } from "./alerts-screen-mocks";
import { renderMobile } from "./render";

let resolveNextPage: ((value: { items: unknown[]; total: number }) => void) | null = null;

const page = (start: number) => ({
  items: Array.from({ length: 50 }, (_, index) =>
    notification(start + index, `Notification ${start + index}`),
  ),
  total: 100,
});

beforeEach(() => {
  Object.defineProperty(Platform, "OS", { configurable: true, value: "android" });
  resolveNextPage = null;
  mockApiFetch.mockImplementation((path: string) => {
    if (path.includes("offset=50")) {
      return new Promise((resolve) => {
        resolveNextPage = resolve;
      });
    }
    if (path.startsWith("/api/me/notifications?")) return Promise.resolve(page(1));
    if (path === "/api/me/notification-preferences") {
      return Promise.resolve({ channels: ["push"], mandatoryCategories: [], overrides: [] });
    }
    return Promise.resolve({});
  });
});

afterEach(() => {
  jest.clearAllMocks();
});

/** What the scroll view reports when its end is on screen. */
const reachEnd = (list: ReturnType<typeof screen.getByTestId>) =>
  fireEvent.scroll(list, {
    nativeEvent: {
      contentOffset: { y: 1200 },
      contentSize: { height: 2000 },
      layoutMeasurement: { height: 800 },
    },
  });

describe("notification pagination (H51)", () => {
  it("loads the next page once when the end is reached", async () => {
    await renderMobile(<NotificationsScreen />);
    await screen.findByText("Notification 1");
    expect(mockSwipeable).toHaveBeenCalledWith(
      expect.objectContaining({ dragOffsetFromRight: -48 }),
    );

    const list = screen.getByTestId("notification-list");
    await act(async () => {
      reachEnd(list);
      reachEnd(list);
    });

    expect(
      mockApiFetch.mock.calls.filter(([path]) => String(path).includes("offset=50")),
    ).toHaveLength(1);
    expect(screen.getByLabelText("loading")).toBeTruthy();

    await act(async () => {
      resolveNextPage?.(page(51));
    });
    await waitFor(() => expect(screen.getByText("Notification 51")).toBeTruthy());
  });
});

describe("Android notification unread indicators (issue #625)", () => {
  it("renders visual unread indicators on unread notifications and hides them when read", async () => {
    mockApiFetch.mockImplementation((path: string) => {
      if (path === "/api/me/notification-preferences") {
        return Promise.resolve({ channels: ["push"], mandatoryCategories: [], overrides: [] });
      }
      if (path.startsWith("/api/me/notifications?")) {
        return Promise.resolve({
          items: [
            notification(1, "Unread announcement"),
            notification(2, "Read announcement", { read_at: "2026-08-22T12:05:00.000Z" }),
          ],
          total: 2,
        });
      }
      return Promise.resolve({});
    });

    await renderMobile(<NotificationsScreen />);

    await waitFor(() => expect(screen.getByText("Unread announcement")).toBeTruthy());
    expect(screen.getByText("Read announcement")).toBeTruthy();

    const unreadDots = screen.getAllByTestId("notification-unread-dot", {
      includeHiddenElements: true,
    });
    expect(unreadDots).toHaveLength(1);
  });

  it("reloads notifications list when app returns to active state", async () => {
    let appStateListener: ((state: string) => void) | undefined;
    jest.spyOn(AppState, "addEventListener").mockImplementation((_event, cb) => {
      appStateListener = cb as (state: string) => void;
      return { remove: jest.fn() } as unknown as ReturnType<typeof AppState.addEventListener>;
    });

    await renderMobile(<NotificationsScreen />);
    await waitFor(() => expect(screen.getByText("Notification 1")).toBeTruthy());

    const initialFetchCount = mockApiFetch.mock.calls.filter(([path]) =>
      String(path).startsWith("/api/me/notifications?"),
    ).length;

    await act(async () => {
      appStateListener?.("active");
    });

    const postResumeFetchCount = mockApiFetch.mock.calls.filter(([path]) =>
      String(path).startsWith("/api/me/notifications?"),
    ).length;

    expect(postResumeFetchCount).toBeGreaterThan(initialFetchCount);
  });
});
