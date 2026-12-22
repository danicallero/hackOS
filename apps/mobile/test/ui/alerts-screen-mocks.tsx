import { Children, type ReactElement } from "react";

/** H50, H51: shared by the notification inbox suites. Import it before the screen. */
type HeaderSide = "headerLeft" | "headerRight";
type HeaderButton = ReactElement<{
  accessibilityLabel: string;
  icon?: string;
  onPress: () => void;
}>;
const mockNavOptions: Partial<Record<HeaderSide, () => ReactElement>> = {};
export const mockRouter = { dismiss: jest.fn(), navigate: jest.fn(), push: jest.fn() };
export const mockApiFetch = jest.fn();
export const mockSwipeable = jest.fn(({ children }: { children: unknown }) => children);
const mockChangeListeners = new Set<() => void>();

/** Header actions are captured to press them like the native header would. */
export function headerButtons(side: HeaderSide): HeaderButton[] {
  const element = mockNavOptions[side]?.() as ReactElement<{ children?: HeaderButton[] }>;
  return element.props.children
    ? (Children.toArray(element.props.children) as HeaderButton[])
    : [element as HeaderButton];
}

export function headerButton(side: HeaderSide, label: string) {
  const button = headerButtons(side).find((item) => item.props.accessibilityLabel === label);
  if (!button) throw new Error(`No ${label} header button`);
  return button;
}

export function notifyInboxChanged() {
  for (const reload of mockChangeListeners) reload();
}

export function notification(id: number, subject: string, overrides: object = {}) {
  return {
    id,
    category: "announcements",
    payload: { subject },
    status: "sent",
    sent_at: null,
    read_at: null,
    created_at: "2026-08-22T12:00:00.000Z",
    ...overrides,
  };
}

/** A `use-cached-api` without the offline cache. */
export function uncachedApi() {
  const ReactLib = require("react");
  return {
    useCachedApi: (_key: string, fetcher: () => Promise<unknown>) => {
      const [data, setData] = ReactLib.useState(null);
      const [loading, setLoading] = ReactLib.useState(false);
      const load = ReactLib.useCallback(async () => {
        setLoading(true);
        setData(await fetcher());
        setLoading(false);
      }, [fetcher]);
      return { data, error: null, loading, load, setData, staleSince: null };
    },
  };
}

jest.mock("expo-router", () => ({
  useNavigation: () => ({
    setOptions: (options: object) => Object.assign(mockNavOptions, options),
  }),
  useRouter: () => mockRouter,
  useScrollToTop: () => {},
}));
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
  default: (props: { children: unknown }) => mockSwipeable(props),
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
jest.mock("@/components/RequestFeedback", () => ({ RequestFeedback: () => null }));
jest.mock("@/components/segmented-control", () => ({ SegmentedControl: () => null }));
jest.mock("@/components/stale-data-banner", () => ({ StaleDataBanner: () => null }));
jest.mock("@/components/symbol", () => ({ SymbolView: () => null }));
jest.mock("@/lib/api", () => ({
  apiFetch: (...args: unknown[]) => mockApiFetch(...args),
}));
jest.mock("@/lib/haptics", () => ({ haptic: jest.fn() }));
jest.mock("@/lib/i18n", () => {
  const copy: Record<string, string> = {
    close: "Close",
    notificationsEmptyHint: "Nothing here",
    notificationsMessages: "Messages",
    notificationsNoUnread: "No unread notifications",
    notificationsPreferences: "Preferences",
    notificationsPullToLoadMore: "Load more messages",
    notificationsUnreadOnly: "Unread only",
    tabNotifications: "Notifications",
  };
  return {
    useLocale: () => ({
      language: "en",
      t: (key: string, values?: { count?: string; total?: string }) =>
        key === "notificationsShowingLatest"
          ? `Showing ${values?.count} of ${values?.total}`
          : (copy[key] ?? key),
    }),
  };
});
jest.mock("@/lib/me-context", () => ({
  useMeContext: () => ({ me: { id: 1, capabilities: [] } }),
}));
jest.mock("@/lib/notification-events", () => ({
  emitNotificationChange: jest.fn(),
  emitNotificationPreferenceChange: jest.fn(),
  subscribeToCategory: () => () => {},
  subscribeToNotificationPreferenceChanges: () => () => {},
  subscribeToNotificationChanges: (listener: () => void) => {
    mockChangeListeners.add(listener);
    return () => mockChangeListeners.delete(listener);
  },
}));
jest.mock("@/lib/server-events", () => ({ subscribeToServerEvent: () => () => {} }));
jest.mock("@/lib/use-android-top-inset", () => ({ useAndroidTopInset: () => 0 }));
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
