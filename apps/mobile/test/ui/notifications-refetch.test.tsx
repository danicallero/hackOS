import { act, waitFor } from "@testing-library/react-native";
import { Children, type ReactElement } from "react";
import { Platform } from "react-native";

// Header actions are captured to press them like the native header would.
type HeaderButton = ReactElement<{
  accessibilityLabel: string;
  icon?: string;
  onPress: () => void;
}>;
const mockNavOptions: { headerLeft?: () => ReactElement; headerRight?: () => ReactElement } = {};
const mockRouter = { dismiss: jest.fn(), navigate: jest.fn(), push: jest.fn() };
function headerButtons(side: "headerLeft" | "headerRight"): HeaderButton[] {
  const element = mockNavOptions[side]?.() as ReactElement<{ children?: HeaderButton[] }>;
  return element.props.children
    ? (Children.toArray(element.props.children) as HeaderButton[])
    : [element as HeaderButton];
}
function _headerButton(side: "headerLeft" | "headerRight", label: string) {
  const button = headerButtons(side).find((item) => item.props.accessibilityLabel === label);
  if (!button) throw new Error(`No ${label} header button`);
  return button;
}
jest.mock("expo-router", () => ({
  useNavigation: () => ({
    setOptions: (options: object) => Object.assign(mockNavOptions, options),
  }),
  useRouter: () => mockRouter,
  useScrollToTop: () => {},
}));

const mockApiFetch = jest.fn();

jest.mock("react-native-reanimated", () => {
  const ReactLib = require("react");
  const Native = jest.requireActual("react-native");
  return {
    __esModule: true,
    default: {
      ScrollView: Native.ScrollView,
      View: Native.View,
      createAnimatedComponent: (component: unknown) => component,
    },
    createAnimatedComponent: (component: unknown) => component,
    runOnJS: (fn: (...args: never[]) => unknown) => fn,
    useAnimatedProps: (factory: () => unknown) => factory(),
    useAnimatedScrollHandler: (handlers: unknown) => handlers,
    useAnimatedStyle: (factory: () => unknown) => factory(),
    useReducedMotion: () => false,
    useSharedValue: (value: unknown) => ReactLib.useRef({ value }).current,
    withSpring: (value: unknown) => value,
    withTiming: (value: unknown) => value,
  };
});
jest.mock("react-native-svg", () => {
  const ReactLib = require("react");
  const Native = jest.requireActual("react-native");
  return {
    __esModule: true,
    default: ({ children }: { children: unknown }) =>
      ReactLib.createElement(Native.View, null, children),
    Circle: Native.View,
  };
});
jest.mock("react-native-gesture-handler/ReanimatedSwipeable", () => ({
  __esModule: true,
  default: ({ children }: { children: unknown }) => children,
}));
jest.mock("@/components/glass-view", () => ({
  GlassView: ({ children }: { children: unknown }) => children,
  isRealLiquidGlassAvailable: () => false,
}));
jest.mock("expo-router/stack", () => ({ __esModule: true, default: { Toolbar: () => null } }));
jest.mock("@/components/reminders-view", () => ({ RemindersView: () => null }));
jest.mock("@/components/native-ui", () => {
  const ReactLib = require("react");
  const Native = jest.requireActual("react-native");
  return {
    EmptyState: ({ title }: { title: string }) => ReactLib.createElement(Native.Text, null, title),
    Section: ({ children }: { children: unknown }) =>
      ReactLib.createElement(Native.View, null, children),
    Separator: () => ReactLib.createElement(Native.View),
    LegacyHeaderIconButton: ({
      accessibilityLabel,
      onPress,
    }: {
      accessibilityLabel: string;
      onPress: () => void;
    }) =>
      ReactLib.createElement(Native.Pressable, {
        accessibilityLabel,
        accessibilityRole: "button",
        onPress,
      }),
  };
});
jest.mock("@/components/RequestFeedback", () => ({
  RequestFeedback: () => null,
}));
jest.mock("@/components/segmented-control", () => ({
  SegmentedControl: () => null,
}));
jest.mock("@/components/stale-data-banner", () => ({
  StaleDataBanner: () => null,
}));
jest.mock("@/components/symbol", () => ({
  SymbolView: () => null,
}));
jest.mock("@/lib/api", () => ({
  apiFetch: (...args: unknown[]) => mockApiFetch(...args),
}));
jest.mock("@/lib/haptics", () => ({ haptic: jest.fn() }));
jest.mock("@/lib/i18n", () => ({
  useLocale: () => ({
    language: "en",
    t: (key: string) =>
      (
        ({
          notificationsEmptyHint: "Nothing here",
          notificationsMessages: "Messages",
          notificationsNoUnread: "No unread notifications",
          notificationsPreferences: "Preferences",
          notificationsUnreadOnly: "Unread only",
          close: "Close",
          tabNotifications: "Notifications",
        }) as Record<string, string>
      )[key] ?? key,
  }),
}));
jest.mock("@/lib/me-context", () => ({
  useMeContext: () => ({ me: { id: 1, capabilities: [] } }),
}));
const mockReloads: Array<() => void> = [];
jest.mock("@/lib/notification-events", () => ({
  emitNotificationChange: jest.fn(),
  subscribeToCategory: () => () => {},
  subscribeToNotificationChanges: (reload: () => void) => {
    mockReloads.push(reload);
    return () => {};
  },
}));
jest.mock("@/lib/server-events", () => ({ subscribeToServerEvent: () => () => {} }));
jest.mock("@/lib/use-android-top-inset", () => ({ useAndroidTopInset: () => 0 }));
const mockStore = new Map<string, unknown>();
jest.mock("@/lib/offline-cache", () => ({
  readCachedValue: async (key: string) => mockStore.get(key) ?? null,
  writeCachedValue: async (key: string, data: unknown, updatedAt: string) => {
    mockStore.set(key, { data, updatedAt });
  },
}));
jest.mock("@/theme/colors", () => ({
  colors: {
    accent: "#007aff",
    background: "#f5f5f7",
    destructive: "#d00",
    elevatedSurface: "#fff",
    label: "#171717",
    secondaryLabel: "#5f6368",
    separator: "#d1d1d6",
    surface: "#fff",
    tertiaryLabel: "#7c7c80",
    transparent: "transparent",
  },
}));

import NotificationsScreen from "@/components/alerts-screen";
import { renderMobile } from "./render";

const item = (id: number, subject: string) => ({
  id,
  category: "announcements",
  payload: { subject },
  status: "sent",
  sent_at: null,
  read_at: null,
  created_at: new Date().toISOString(),
});

let inbox: ReturnType<typeof item>[];
let failing: boolean;

const refetch = () =>
  act(async () => {
    for (const reload of mockReloads) reload();
  });

beforeEach(() => {
  mockStore.clear();
  mockReloads.length = 0;
  failing = false;
  inbox = [item(1, "Kickoff moved"), item(2, "Lunch is ready")];
  Object.defineProperty(Platform, "OS", { configurable: true, value: "ios" });
  mockApiFetch.mockImplementation((path: string) => {
    if (!path.startsWith("/api/me/notifications?")) return Promise.resolve({});
    if (failing) return Promise.reject(new Error("offline"));
    return Promise.resolve({ items: inbox, total: inbox.length });
  });
});

describe("inbox refetch (H51)", () => {
  it("keeps the rendered notifications when a refetch returns the same page", async () => {
    const screen = await renderMobile(<NotificationsScreen />);
    await waitFor(() => expect(screen.getByText("Kickoff moved")).toBeTruthy());

    await refetch();

    expect(screen.getByText("Kickoff moved")).toBeTruthy();
    expect(screen.getByText("Lunch is ready")).toBeTruthy();
  });

  it("keeps the previous notifications when a refetch fails", async () => {
    const screen = await renderMobile(<NotificationsScreen />);
    await waitFor(() => expect(screen.getByText("Kickoff moved")).toBeTruthy());

    failing = true;
    await refetch();

    expect(screen.getByText("Kickoff moved")).toBeTruthy();
    expect(screen.getByText("Lunch is ready")).toBeTruthy();
  });
});
