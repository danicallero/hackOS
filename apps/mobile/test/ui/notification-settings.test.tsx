import { act, fireEvent, screen } from "@testing-library/react-native";
import { Dimensions, Platform } from "react-native";
import type { ScheduleItem } from "@/lib/schedule";

const mockSchedule: { data: ScheduleItem[] } = { data: [] };
const mockSubscribed = new Set<number>();
const mockToggleEntry = jest.fn((item: ScheduleItem) => {
  if (mockSubscribed.has(item.id)) mockSubscribed.delete(item.id);
  else mockSubscribed.add(item.id);
});

const mockSetOptions = jest.fn();
const mockTogglePreference = jest.fn();
const mockSetChannels = jest.fn();
jest.mock("expo-router", () => ({
  useIsFocused: () => true,
  useNavigation: () => ({ canGoBack: () => true, goBack: jest.fn(), setOptions: mockSetOptions }),
  useRouter: () => ({ push: jest.fn() }),
  useFocusEffect: () => {},
}));
jest.mock("expo-router/stack", () => ({ __esModule: true, default: { Screen: () => null } }));
jest.mock("@/theme/colors", () => ({
  colors: new Proxy({}, { get: () => "#000000" }),
}));
jest.mock("@/components/symbol", () => ({ SymbolView: () => null }));
jest.mock("@/components/glass-view", () => ({
  GlassView: ({ children }: { children: unknown }) => children,
  isRealLiquidGlassAvailable: () => false,
}));
jest.mock("@/components/announcement-manage-view", () => ({ ManageAnnouncementsView: () => null }));
jest.mock("@/components/RequestFeedback", () => ({ RequestFeedback: () => null }));
jest.mock("@/components/stale-data-banner", () => ({ StaleDataBanner: () => null }));
jest.mock("@/lib/api", () => ({ apiFetch: jest.fn() }));
jest.mock("@/lib/router-tabs-inset", () => ({
  useRouterTabBarBottomInset: () => 0,
  useRouterTabBarScrollBottomInset: () => 0,
}));
const mockMe = { capabilities: [] as string[] };
jest.mock("@/lib/me-context", () => ({ useMeContext: () => ({ me: mockMe }) }));
jest.mock("@/lib/use-cached-api", () => ({
  useCachedApi: () => ({
    data: mockSchedule.data,
    loading: false,
    error: null,
    staleSince: null,
    load: jest.fn().mockResolvedValue(undefined),
  }),
}));
jest.mock("@/lib/use-notification-preferences", () => ({
  useNotificationPreferences: () => ({
    prefs: { overrides: [] },
    channels: ["in_app", "email", "push"],
    enabledFor: (category: string) => category !== "promotional",
    emailLockedFor: (category: string) => category === "queue",
    toggle: mockTogglePreference,
    setChannels: mockSetChannels,
    load: jest.fn().mockResolvedValue(undefined),
    retry: jest.fn(),
    loading: false,
    error: null,
    actionError: null,
    savingKey: null,
    staleSince: null,
  }),
}));
jest.mock("@/lib/use-schedule-notifications", () => ({
  itemCategory: (id: number) => `schedule:${id}`,
  kindCategory: (kind: string) => `schedule:type:${kind}`,
  useScheduleNotifications: () => ({
    ready: true,
    error: null,
    savingKey: null,
    load: mockLoadNotifications,
    retry: jest.fn(),
    isEntrySubscribed: (item: ScheduleItem) => mockSubscribed.has(item.id),
    categoryState: () => "off",
    toggleCategory: jest.fn(),
    toggleEntry: mockToggleEntry,
  }),
}));
const mockLoadNotifications = jest.fn().mockResolvedValue(undefined);
jest.mock("@/lib/live-activities/use-live-activities-setting", () => ({
  useLiveActivitiesSetting: () => ({ available: false, enabled: false, error: null }),
}));
jest.mock("@/lib/live-activities/use-live-activity-kinds", () => ({
  useLiveActivityKinds: () => ({ kinds: [], error: null, load: jest.fn() }),
}));
// The native menu: each choice as a button carrying the menu's own label.
jest.mock("@/components/app-menu", () => {
  const ReactLib = require("react");
  const Native = require("react-native");
  type MockAction = {
    id?: string;
    title: string;
    state?: string;
    attributes?: { disabled?: boolean };
    subactions?: MockAction[];
  };
  const flat = (actions: MockAction[]): MockAction[] =>
    actions.flatMap((action) => (action.subactions ? flat(action.subactions) : [action]));
  return {
    MenuView: ({
      actions,
      onPressAction,
      children,
    }: {
      actions: MockAction[];
      onPressAction: (event: { nativeEvent: { event: string } }) => void;
      children: unknown;
    }) =>
      ReactLib.createElement(
        Native.View,
        null,
        children,
        flat(actions).map((action) =>
          ReactLib.createElement(Native.Pressable, {
            key: action.id ?? action.title,
            accessibilityLabel: `menu: ${action.title}`,
            accessibilityState: {
              checked: action.state === "on",
              disabled: Boolean(action.attributes?.disabled),
            },
            disabled: action.attributes?.disabled,
            onPress: () => onPressAction({ nativeEvent: { event: action.id ?? action.title } }),
          }),
        ),
      ),
  };
});

// The channel menu is SwiftUI on iOS: its choices render as plain buttons here.
jest.mock("@/components/channel-menu", () => {
  const ReactLib = require("react");
  const Native = require("react-native");
  type MockItem = { id: string; label: string; selected: boolean; disabled?: boolean };
  return {
    ChannelMenu: ({
      items,
      offLabel,
      onToggle,
      onOff,
      children,
    }: {
      items: MockItem[];
      offLabel: string;
      onToggle: (id: string) => void;
      onOff: () => void;
      children: unknown;
    }) =>
      ReactLib.createElement(
        Native.View,
        null,
        children,
        ReactLib.createElement(Native.Pressable, {
          accessibilityLabel: `menu: ${offLabel}`,
          onPress: onOff,
        }),
        items.map((item) =>
          ReactLib.createElement(Native.Pressable, {
            key: item.id,
            accessibilityLabel: `menu: ${item.label}`,
            accessibilityState: { checked: item.selected, disabled: Boolean(item.disabled) },
            disabled: item.disabled,
            onPress: () => onToggle(item.id),
          }),
        ),
      ),
  };
});

import {
  NotificationCategoryScreen,
  NotificationSettingsScreen,
} from "@/components/notification-settings-screen";
import { ReminderPickerScreen } from "@/components/reminders-view";
import { renderMobile } from "./render";

function activity(id: number, hour: number, type = "talk"): ScheduleItem {
  const start = new Date(Date.now() + 86_400_000);
  start.setHours(hour, 0, 0, 0);
  return {
    id,
    title: `Activity ${id}`,
    startsAt: start.toISOString(),
    endsAt: new Date(start.getTime() + 3_600_000).toISOString(),
    type,
    location: null,
  } as unknown as ScheduleItem;
}

beforeEach(() => {
  mockToggleEntry.mockClear();
  mockTogglePreference.mockClear();
  mockSetChannels.mockClear();
  mockSubscribed.clear();
  mockMe.capabilities = [];
  mockSetOptions.mockClear();
  mockSchedule.data = [1, 2, 3, 4, 5].map((id) => activity(id, 8 + id, id % 2 ? "talk" : "meal"));
});

async function typeSearch(text: string) {
  const { headerSearchBarOptions } = mockSetOptions.mock.calls.at(-1)?.[0] ?? {};
  await act(async () => headerSearchBarOptions.onChangeText({ nativeEvent: { text } }));
}

describe("Activity reminders settings (H59)", () => {
  it("titles the page, then bulk switches by type", async () => {
    await renderMobile(<NotificationCategoryScreen />);

    const headers = (await screen.findAllByRole("header")).map((node) => node.props.children);
    expect(headers).toEqual(["Activity reminders", "By activity type"]);
  });

  it("searches activities from the header and toggles one", async () => {
    await renderMobile(<NotificationCategoryScreen />);
    await screen.findByText("By activity type");

    await typeSearch("activity 4");
    expect(screen.queryByText("By activity type")).toBeNull();
    expect(screen.getByText("Activity 4")).toBeTruthy();
    expect(screen.queryByText("Activity 2")).toBeNull();
    expect(screen.getByLabelText("Reminder off for Activity 4")).toBeTruthy();

    await typeSearch("zzz");
    expect(screen.getByText("No results")).toBeTruthy();
  });

  it("offers only email for queue calls, as a switch locked while no device is registered (H51)", async () => {
    await renderMobile(<NotificationSettingsScreen />);
    expect(await screen.findByText("Queue calls by email")).toBeTruthy();
    expect(screen.getByText(/They always arrive in the app/)).toBeTruthy();
    // A single channel is a switch, never a menu with Off and one choice.
    expect(screen.queryByLabelText(/^Queue calls, /)).toBeNull();
  });

  it("offers promotional email as its own switch, off until chosen (H51)", async () => {
    await renderMobile(<NotificationSettingsScreen />);
    const label = "News and other activities from the organizers";
    const toggle = await screen.findByRole("switch", { name: new RegExp(label) });
    expect(toggle).not.toBeChecked();
    await act(async () => fireEvent(toggle, "valueChange", true));
    expect(mockTogglePreference).toHaveBeenCalledWith("promotional", "email", true);
  });

  it("lists every type with its channels and changes one from its menu (H51)", async () => {
    await renderMobile(<NotificationSettingsScreen />);
    expect(await screen.findByLabelText("Announcements, Inbox, Email, Push")).toBeTruthy();
    expect(screen.getByText("From a challenge's company to its teams.")).toBeTruthy();
    const push = screen.getAllByLabelText("menu: Push notifications")[0];
    if (!push) throw new Error("no push choice");
    await act(async () => fireEvent.press(push));
    expect(mockTogglePreference).toHaveBeenCalledWith("announcements", "push", false);
  });

  it("lists what reaches the person, with the channels it is sent through (H51)", async () => {
    await renderMobile(<NotificationSettingsScreen />);
    for (const label of ["Application updates", "Project invitations"])
      expect(screen.getByLabelText(`${label}, Inbox, Email, Push`)).toBeTruthy();
    // The help desk sends no email.
    expect(screen.getByLabelText("Help desk, Inbox, Push")).toBeTruthy();
  });

  it("offers the notices of campaigns only to whoever sends them (H51, #1420)", async () => {
    const row = "Emails and social, Inbox, Email, Push";
    const { unmount } = await renderMobile(<NotificationSettingsScreen />);
    expect(await screen.findByLabelText("Announcements, Inbox, Email, Push")).toBeTruthy();
    expect(screen.queryByLabelText(row)).toBeNull();
    await unmount();

    mockMe.capabilities = ["campaigns:send"];
    await renderMobile(<NotificationSettingsScreen />);
    expect(await screen.findByLabelText(row)).toBeTruthy();
  });

  it("turns a type off in one save from its menu's Off (H51)", async () => {
    await renderMobile(<NotificationSettingsScreen />);
    await screen.findByLabelText("Announcements, Inbox, Email, Push");
    const off = screen.getAllByLabelText("menu: Off")[0];
    if (!off) throw new Error("no Off choice");
    await act(async () => fireEvent.press(off));
    expect(mockSetChannels).toHaveBeenCalledWith("announcements", [
      { channel: "in_app", enabled: false },
      { channel: "email", enabled: false },
      { channel: "push", enabled: false },
    ]);
  });

  it("filters one kind's activities by search", async () => {
    await renderMobile(<ReminderPickerScreen kind="talk" />);
    expect(screen.getByText("Activity 1")).toBeTruthy();
    expect(screen.getByText("Activity 3")).toBeTruthy();

    await typeSearch("3");
    expect(screen.queryByText("Activity 1")).toBeNull();
    expect(screen.getByText("Activity 3")).toBeTruthy();
  });

  it("centers every switch in its row and keeps times on one line", async () => {
    mockSubscribed.add(5);
    await renderMobile(<NotificationCategoryScreen />);

    await screen.findByText("By activity type");
    const switches = screen.getAllByRole("switch");
    // One per activity type: the channels are in the type's menu on Notifications.
    expect(switches).toHaveLength(2);
    for (const toggle of switches) {
      expect(toggle).toHaveStyle({ alignSelf: "center" });
    }
  });

  it("stacks the time over the name at accessibility sizes, never shrinking it (#2002)", async () => {
    const metrics = { width: 390, height: 844, scale: 2, fontScale: 3.571 };
    const before = Dimensions.get("window");
    Dimensions.set({ window: metrics, screen: metrics });
    await renderMobile(<ReminderPickerScreen kind="talk" />);
    const name = screen.getByText("Activity 1");
    expect(name.props.numberOfLines).toBeUndefined();
    const row = screen.getByRole("button", { name: /^Activity 1/ });
    expect(row).toHaveStyle({ flexDirection: "column" });
    Dimensions.set({ window: before, screen: before });
  });

  describe("on Android (#1997)", () => {
    beforeEach(() => jest.replaceProperty(Platform, "OS", "android"));
    afterEach(() => jest.restoreAllMocks());

    it.each([
      ["the reminders of a kind", () => <ReminderPickerScreen kind="talk" />],
      ["the activity reminders", () => <NotificationCategoryScreen />],
    ])("searches %s from the app's own button, not Material's", async (_name, page) => {
      await renderMobile(page());
      for (const [options] of mockSetOptions.mock.calls)
        expect(options).not.toHaveProperty("headerSearchBarOptions");
      expect(screen.getByRole("button", { name: "Back" })).toBeTruthy();

      await act(async () => fireEvent.press(screen.getByRole("button", { name: "Search" })));
      await act(async () =>
        fireEvent.changeText(screen.getByPlaceholderText("Search schedule"), "activity 3"),
      );
      expect(screen.getByText("Activity 3")).toBeTruthy();
      expect(screen.queryByText("Activity 1")).toBeNull();

      await act(async () => fireEvent.press(screen.getByRole("button", { name: "Cancel" })));
      expect(screen.queryByPlaceholderText("Search schedule")).toBeNull();
      expect(screen.getByRole("button", { name: "Search" })).toBeTruthy();
    });
  });
});
