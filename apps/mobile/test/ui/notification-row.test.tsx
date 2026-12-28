import "./alerts-screen-mocks";
import { fireEvent, screen } from "@testing-library/react-native";
import { StyleSheet } from "react-native";

jest.mock("@/lib/use-cached-api", () => require("./alerts-screen-mocks").uncachedApi());
jest.mock("@/components/person-avatar", () => ({
  ...jest.requireActual("@/components/person-avatar"),
  PersonAvatar: ({ name }: { name: string }) => {
    const { View } = require("react-native");
    return <View testID={`face:${name}`} />;
  },
}));
jest.mock("@/components/company-logo", () => ({
  Logo: ({ profile }: { profile: { logoUrl: string } }) => {
    const { View } = require("react-native");
    return <View testID={`logo:${profile.logoUrl}`} />;
  },
  logoCorner: () => 10,
}));

import NotificationsScreen from "@/components/alerts-screen";
import { mockApiFetch, mockRouter, notification } from "./alerts-screen-mocks";
import { renderMobile } from "./render";

const hidden = { includeHiddenElements: true };

async function show(overrides: object) {
  mockApiFetch.mockImplementation((path: string) =>
    Promise.resolve(
      path.startsWith("/api/me/notifications?")
        ? { items: [notification(1, "Ada invites you to Kelp", overrides)], total: 1 }
        : { read_at: "2026-08-22T12:05:00.000Z" },
    ),
  );
  await renderMobile(<NotificationsScreen />);
  return screen.findByRole("button", { name: /Ada invites you to Kelp/ });
}

afterEach(() => jest.clearAllMocks());

describe("a notification in the inbox (H50)", () => {
  it("shows who sent it, and the company it is about", async () => {
    await show({
      actor: { id: 5, name: "Ada", photoUrl: null },
      about: { kind: "company", id: 3, name: "Faro", logoUrl: "faro.png" },
    });
    expect(screen.getByTestId("face:Ada", hidden)).toBeTruthy();
    expect(screen.getByTestId("logo:faro.png", hidden)).toBeTruthy();
  });

  it("shows an activity by its kind, or by the logo of the only company that runs it", async () => {
    const about = { kind: "activity", id: 7, type: "meal", logoUrl: null };
    await show({ category: "schedule:7", about });
    expect(screen.getByTestId("notification-activity", hidden)).toBeTruthy();
    expect(screen.queryByTestId(/^face:/, hidden)).toBeNull();

    await screen.unmount();
    await show({ category: "schedule:7", about: { ...about, logoUrl: "nimbus.png" } });
    expect(screen.queryByTestId("notification-activity", hidden)).toBeNull();
    expect(screen.getByTestId("logo:nimbus.png", hidden)).toBeTruthy();
  });

  it("closes the sheet and then opens what it is about, marked as read", async () => {
    const about = { kind: "activity", id: 7, type: "meal", logoUrl: null };
    const row = await show({ category: "schedule:7", about });
    expect(row.props.accessibilityState.expanded).toBeUndefined();
    await fireEvent.press(row);
    expect(mockRouter.navigate).toHaveBeenCalledWith(
      { pathname: "/schedule/[id]", params: { id: "7" } },
      { withAnchor: true },
    );
    expect(mockRouter.dismiss.mock.invocationCallOrder[0]).toBeLessThan(
      mockRouter.navigate.mock.invocationCallOrder[0],
    );
    expect(mockApiFetch).toHaveBeenCalledWith("/api/me/notifications/1/read", { method: "POST" });
  });

  it("opens a long message in place", async () => {
    const body = "Pizza in the main hall until 23:00.";
    const row = await show({ payload: { subject: "Ada invites you to Kelp", body } });
    expect(screen.getByText(body).props.numberOfLines).toBe(3);
    await fireEvent.press(row);
    expect(screen.getByText(body).props.numberOfLines).toBeUndefined();
    expect(mockRouter.navigate).not.toHaveBeenCalled();
  });

  it("is read as one sentence, which says when it is unread", async () => {
    const unread = await show({
      payload: { subject: "Ada invites you to Kelp", body: "Open it." },
    });
    expect(unread.props.accessibilityLabel).toBe(
      "notificationsUnread. Ada invites you to Kelp. Aug\u00a022. Open it.",
    );
    expect(screen.getByTestId("notification-unread-dot", hidden)).toBeTruthy();

    await screen.unmount();
    const read = await show({ read_at: "2026-08-22T12:05:00.000Z" });
    expect(read.props.accessibilityLabel).toMatch(/^Ada invites/);
    expect(screen.queryByTestId("notification-unread-dot", hidden)).toBeNull();
  });

  it("lets the sheet's glass show through: a swipe draws its action only where the row leaves (R043)", async () => {
    const row = await show({});
    expect(StyleSheet.flatten(row.props.style).backgroundColor).toBeUndefined();
  });
});
