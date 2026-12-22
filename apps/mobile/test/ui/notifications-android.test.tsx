import "./alerts-screen-mocks";
import { act, fireEvent, screen, waitFor } from "@testing-library/react-native";
import { AppState, Platform, StyleSheet } from "react-native";

jest.mock("@/lib/use-cached-api", () => require("./alerts-screen-mocks").uncachedApi());

import NotificationsScreen from "@/components/alerts-screen";
import { mockApiFetch, mockSwipeable, notification } from "./alerts-screen-mocks";
import { renderMobile } from "./render";

let resolveNextPage: ((value: { items: unknown[]; total: number }) => void) | null = null;

const page = (start: number) => ({
  items: Array.from({ length: 20 }, (_, index) =>
    notification(start + index, `Notification ${start + index}`),
  ),
  total: 40,
});

beforeEach(() => {
  Object.defineProperty(Platform, "OS", { configurable: true, value: "android" });
  resolveNextPage = null;
  mockApiFetch.mockImplementation((path: string) => {
    if (path.includes("offset=20")) {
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

describe("Android notification pagination (H51)", () => {
  it("offers an accessible tap fallback and never starts duplicate page loads", async () => {
    await renderMobile(<NotificationsScreen />);

    expect(mockSwipeable).toHaveBeenCalledWith(
      expect.objectContaining({ dragOffsetFromRight: -48 }),
    );

    const loadMore = await screen.findByRole("button", { name: "Load more messages" });
    // The queried element is the host view, so its style is already resolved.
    expect(StyleSheet.flatten(loadMore.props.style).height).toBe(44);

    await act(async () => {
      fireEvent.press(loadMore);
      fireEvent.press(loadMore);
    });

    expect(
      mockApiFetch.mock.calls.filter(([path]) => String(path).includes("offset=20")),
    ).toHaveLength(1);

    await act(async () => {
      resolveNextPage?.(page(21));
    });
    await waitFor(() => expect(screen.getByText("Notification 21")).toBeTruthy());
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
