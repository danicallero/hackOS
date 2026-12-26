import { fireEvent, screen } from "@testing-library/react-native";
import {
  Dimensions,
  Pressable as MockPressable,
  Text as MockText,
  View as MockView,
  Text,
} from "react-native";
import { paintedSpan } from "./painted-span";
import { renderMobile } from "./render";

type MockItem = {
  accessibilityLabel?: string;
  children?: React.ReactNode;
  icon?: string;
  onPress?: () => void;
};

const mockSetOptions = jest.fn();
let mockGlass = false;
jest.mock("expo-router", () => ({
  useFocusEffect: jest.fn(),
  useNavigation: () => ({ setOptions: mockSetOptions }),
  useRouter: () => ({}),
}));
jest.mock("expo-router/stack", () => {
  const Stack = {
    Screen: (props: { options: unknown }) => {
      mockSetOptions(props.options);
      return null;
    },
    Toolbar: Object.assign(({ children }: { children: React.ReactNode }) => children, {
      Button: ({ icon, accessibilityLabel, onPress }: MockItem) => (
        <MockPressable accessibilityLabel={accessibilityLabel} onPress={onPress} testID={icon} />
      ),
      Menu: ({ accessibilityLabel, children }: MockItem) => (
        <MockView accessibilityLabel={accessibilityLabel} testID="native-menu">
          {children}
        </MockView>
      ),
      Label: () => null,
      MenuAction: ({ children }: MockItem) => <MockText>{children}</MockText>,
      Spacer: () => null,
      View: () => null,
    }),
  };
  return { __esModule: true, default: Stack, Stack };
});
jest.mock("@/components/app-refresh-control", () => ({ usePullRefresh: () => undefined }));
jest.mock("@/components/glass-view", () => ({ isRealLiquidGlassAvailable: () => mockGlass }));
jest.mock("@/components/header-back-button", () => ({ EntryBackToolbar: () => null }));
jest.mock("@/components/native-ui", () => ({ Section: () => null, StatusPill: () => null }));
jest.mock("@/components/pressable-feedback", () => ({ PressableFeedback: () => null }));
jest.mock("@/components/glass-icon-button", () => ({
  GlassIconButton: ({
    icon,
    accessibilityLabel,
    onPress,
  }: {
    icon: string;
    accessibilityLabel: string;
    onPress: () => void;
  }) => <MockPressable accessibilityLabel={accessibilityLabel} onPress={onPress} testID={icon} />,
}));
jest.mock("@/components/project-ui", () => ({ NavRow: () => null }));
jest.mock("@/components/symbol", () => ({ SymbolView: () => null }));
jest.mock("@/lib/api", () => ({ apiFetch: jest.fn() }));
jest.mock("@/theme/colors", () => ({ colors: new Proxy({}, { get: () => "#000" }) }));
jest.mock("@/lib/bar-title", () => ({ useBarTitleOptions: () => ({}) }));
jest.mock("@/lib/help-topic-selection", () => ({
  seedTopicSelection: jest.fn(),
  useTopicSelection: () => ({ selected: [] }),
}));
jest.mock("@/lib/i18n", () => ({ useLocale: () => ({ t: (k: string) => k }) }));
jest.mock("@/lib/notification-events", () => ({ subscribeToNotificationChanges: jest.fn() }));
jest.mock("@/lib/router-tabs-inset", () => ({ useRouterTabBarScrollBottomInset: () => 0 }));
jest.mock("@/lib/server-events", () => ({
  startDomainEventStream: jest.fn(),
  subscribeToServerEvent: jest.fn(),
}));
jest.mock("@/theme", () => ({
  colors: new Proxy({}, { get: () => "#000" }),
  radius: new Proxy({}, { get: () => 8 }),
  space: new Proxy({}, { get: () => 8 }),
  type: new Proxy({}, { get: () => ({}) }),
}));
jest.mock("@/theme/layout-participant", () => ({ useParticipantLayout: () => ({ content: {} }) }));

import { Platform } from "react-native";
import { HelpPage, helpSearchSurface } from "@/components/help-desk/primitives";

const search = { placeholder: "Find a helper", onChange: jest.fn() };
const original = Platform.OS;
afterEach(() => {
  Object.defineProperty(Platform, "OS", { value: original, configurable: true });
  mockSetOptions.mockClear();
  mockGlass = false;
});

function scrollOf(element: { parent: unknown; type: unknown }) {
  let node = element as { parent: unknown; type: unknown; props?: Record<string, unknown> } | null;
  while (node && node.type !== "RCTScrollView") node = node.parent as typeof node;
  if (!node) throw new Error("no scroll view");
  return node as { props: Record<string, unknown> };
}

function setOs(os: string) {
  Object.defineProperty(Platform, "OS", { value: os, configurable: true });
}

describe("help desk search surface", () => {
  it("maps platforms to exactly one surface", () => {
    expect(helpSearchSurface("ios")).toBe("native");
    expect(helpSearchSurface("android")).toBe("inline");
  });

  it("iOS: native header search only, no inline field", async () => {
    setOs("ios");
    await renderMobile(
      <HelpPage title="Helpers" search={search}>
        <Text>body</Text>
      </HelpPage>,
    );
    expect(mockSetOptions.mock.calls[0][0].headerSearchBarOptions).toMatchObject({
      placeholder: "Find a helper",
      placement: "integratedButton",
    });
    expect(screen.queryByPlaceholderText("Find a helper")).toBeNull();
  });

  it("Android: one inline field, no native header search", async () => {
    setOs("android");
    await renderMobile(
      <HelpPage title="Helpers" search={search}>
        <Text>body</Text>
      </HelpPage>,
    );
    expect(mockSetOptions.mock.calls[0][0].headerSearchBarOptions).toBeUndefined();
    expect(screen.getAllByPlaceholderText("Find a helper")).toHaveLength(1);
  });

  it("renders no search when the screen has none", async () => {
    setOs("android");
    await renderMobile(
      <HelpPage title="Helpers">
        <Text>body</Text>
      </HelpPage>,
    );
    expect(screen.queryByPlaceholderText("Find a helper")).toBeNull();
  });

  it("glass: a pushed page with a fixed title gets the fixed header and native search from ONE options call", async () => {
    setOs("ios");
    mockGlass = true;
    await renderMobile(
      <HelpPage title="Helpers" fixedTitle search={search}>
        <Text>body</Text>
      </HelpPage>,
    );
    // Only navigation.setOptions: a <Stack.Screen> would replace these with a large title.
    expect(mockSetOptions).toHaveBeenCalledTimes(1);
    expect(mockSetOptions.mock.calls[0][0]).toMatchObject({
      headerLargeTitle: false,
      headerTransparent: true,
      headerBlurEffect: "none",
      scrollEdgeEffects: { top: "soft" },
      headerBackVisible: true,
      headerSearchBarOptions: { placeholder: "Find a helper", placement: "integratedButton" },
    });
    expect(mockSetOptions.mock.calls[0][0].headerStyle).toBeUndefined();
  });

  it("glass: a tab root with a fixed title hides the back item", async () => {
    setOs("ios");
    mockGlass = true;
    await renderMobile(
      <HelpPage title="Help desk" fixedTitle showBack={false}>
        <Text>body</Text>
      </HelpPage>,
    );
    expect(mockSetOptions.mock.calls[0][0].headerBackVisible).toBe(false);
    expect(mockSetOptions.mock.calls[0][0].headerSearchBarOptions).toBeUndefined();
  });

  it("lists dismiss the keyboard on drag", async () => {
    setOs("ios");
    await renderMobile(
      <HelpPage title="Helpers" search={search}>
        <Text>body</Text>
      </HelpPage>,
    );
    expect(scrollOf(screen.getByText("body")).props.keyboardDismissMode).toBe("on-drag");
  });
});

describe("help desk bar destinations (H63)", () => {
  const team = { id: "helpers", title: "Support team", icon: "person.2" as const };
  const coverage = { id: "coverage", title: "Coverage", icon: "chart.bar" as const };

  async function renderBar(items: (typeof team | typeof coverage)[], onPress = jest.fn()) {
    await renderMobile(
      <HelpPage
        title="Help desk"
        fixedTitle
        showBack={false}
        menu={{ label: "More", items: items.map((item) => ({ ...item, onPress })) }}
      >
        <Text>body</Text>
      </HelpPage>,
    );
    if (!mockGlass) {
      const { headerRight } = mockSetOptions.mock.calls.at(-1)?.[0] ?? {};
      await renderMobile(headerRight());
    }
    return onPress;
  }

  const bars = [
    ["Liquid Glass iOS", "ios", true],
    ["earlier iOS", "ios", false],
    ["Android", "android", false],
  ] as const;

  it.each(bars)("%s: a single destination is its own button", async (_name, os, glass) => {
    setOs(os);
    mockGlass = glass;
    const onPress = await renderBar([team]);
    expect(screen.queryByLabelText("More")).toBeNull();
    expect(screen.getByTestId("person.2")).toBe(screen.getByLabelText("Support team"));
    await fireEvent.press(screen.getByLabelText("Support team"));
    expect(onPress).toHaveBeenCalledTimes(1);
  });

  it.each(bars)("%s: two destinations stay in the menu", async (_name, os, glass) => {
    setOs(os);
    mockGlass = glass;
    await renderBar([team, coverage]);
    expect(screen.getByLabelText("More")).toBeTruthy();
    expect(screen.queryByLabelText("Support team")).toBeNull();
  });
});

it.each([
  "live",
  "resolved",
  "cancelled",
] as const)("runs the %s request's hero under the Duo's side column (H55, #1894)", async (tone) => {
  const page = { left: 0, right: 84 };
  await renderMobile(
    <HelpPage title="helpRequestTitle" tinted hero={{ tone }}>
      <Text testID="request">request</Text>
    </HelpPage>,
    { insets: page },
  );
  const { width } = Dimensions.get("window");
  expect(paintedSpan("help-hero", width, page)).toEqual({ left: 0, right: width });
  expect(paintedSpan("request", width, page).right).toBeLessThanOrEqual(width - page.right);
});
