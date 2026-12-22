import "./alerts-screen-mocks";
import { act, fireEvent, waitFor } from "@testing-library/react-native";
import { Platform, StyleSheet } from "react-native";

jest.mock("@/lib/use-cached-api", () => require("./alerts-screen-mocks").uncachedApi());

import NotificationsScreen from "@/components/alerts-screen";
import {
  headerButton,
  headerButtons,
  mockApiFetch,
  mockRouter,
  notification,
  notifyInboxChanged,
} from "./alerts-screen-mocks";
import { renderMobile } from "./render";

const unreadItem = notification(123, "Kickoff moved");

beforeEach(() => {
  Object.defineProperty(Platform, "OS", { configurable: true, value: "ios" });
  mockApiFetch.mockImplementation((path: string, init?: { method?: string }) => {
    if (init?.method === "POST" && path === "/api/me/notifications/123/read") {
      return Promise.resolve({ id: 123, read_at: "2026-08-22T12:05:00.000Z" });
    }
    if (path.startsWith("/api/me/notifications?")) {
      return Promise.resolve({ items: [unreadItem], total: 1 });
    }
    if (path === "/api/me/notification-preferences") {
      return Promise.resolve({ channels: ["push"], mandatoryCategories: [], overrides: [] });
    }
    return Promise.resolve({});
  });
});

afterEach(() => {
  jest.clearAllMocks();
});

describe("unread only keeps what is being read (H50, #489)", () => {
  it("keeps a read notification through refreshes until the filter changes", async () => {
    let readOnServer = false;
    mockApiFetch.mockImplementation((path: string, init?: { method?: string }) => {
      if (init?.method === "POST") {
        readOnServer = true;
        return Promise.resolve({ id: 123, read_at: "2026-08-22T12:05:00.000Z" });
      }
      const gone = readOnServer && path.includes("unread=true");
      return Promise.resolve(
        gone ? { items: [], total: 0 } : { items: [{ ...unreadItem }], total: 1 },
      );
    });
    const inbox = await renderMobile(<NotificationsScreen />);
    const toggle = () =>
      act(async () => {
        headerButton("headerRight", "Unread only").props.onPress();
      });
    await toggle();
    const row = await inbox.findByRole("button", { name: /Kickoff moved/ });
    await act(async () => {
      fireEvent.press(row);
    });
    // The server's unread page no longer has it; closing it is not leaving the view.
    await act(async () => notifyInboxChanged());
    await act(async () => {
      fireEvent.press(row);
    });
    expect(inbox.getByText("Kickoff moved")).toBeTruthy();

    await toggle();
    await toggle();
    await waitFor(() => expect(inbox.queryByText("Kickoff moved")).toBeNull());
    expect(inbox.getByText("No unread notifications")).toBeTruthy();
  });
});

describe("swipe actions at rest (R043)", () => {
  it("paints the row opaque so the action layer beneath never shows through", async () => {
    mockApiFetch.mockImplementation((path: string) =>
      Promise.resolve(
        path.startsWith("/api/me/notifications?") ? { items: [unreadItem], total: 1 } : {},
      ),
    );
    const inbox = await renderMobile(<NotificationsScreen />);
    const row = await inbox.findByRole("button", { name: /Kickoff moved/ });
    const style = StyleSheet.flatten(row.props.style);
    expect(style.backgroundColor).toBe("#fff");
  });
});

describe("notifications sheet header (H51)", () => {
  it("puts the envelope filter beside the gear and sends the gear to Account → Notifications", async () => {
    await renderMobile(<NotificationsScreen />);
    expect(headerButtons("headerLeft").map((button) => button.props.accessibilityLabel)).toEqual([
      "Close",
    ]);
    expect(headerButtons("headerRight").map((button) => button.props.accessibilityLabel)).toEqual([
      "Unread only",
      "Preferences",
    ]);
    expect(headerButton("headerRight", "Unread only").props.icon).toBe("envelope.badge");

    headerButton("headerLeft", "Close").props.onPress();
    expect(mockRouter.dismiss).toHaveBeenCalledTimes(1);
    expect(mockRouter.navigate).not.toHaveBeenCalled();

    mockRouter.dismiss.mockClear();
    headerButton("headerRight", "Preferences").props.onPress();

    // The sheet closes first so the Schedule stack does not keep it on top.
    expect(mockRouter.dismiss).toHaveBeenCalledTimes(1);
    expect(mockRouter.navigate).toHaveBeenCalledWith({
      pathname: "/(tabs)/others/account",
      params: { highlight: "notifications", highlightAt: expect.any(String) },
    });
    expect(mockRouter.dismiss.mock.invocationCallOrder[0]).toBeLessThan(
      mockRouter.navigate.mock.invocationCallOrder[0],
    );
    expect(mockRouter.push).not.toHaveBeenCalled();
  });
});
