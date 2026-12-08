import { Dimensions } from "react-native";

const mockSetOptions = jest.fn();
let mockBarEdge: "left" | "right" | null = null;
let mockListProps: Record<string, unknown> = {};
let mockPanes: {
  enabled: boolean;
  rootOptions: Record<string, unknown>;
}[] = [];

jest.mock("@/lib/apple-platform", () => ({ isIPadAppOnMac: () => false }));
jest.mock("@/components/glass-view", () => ({
  ...jest.requireActual("@/components/glass-view"),
  isRealLiquidGlassAvailable: () => true,
}));
jest.mock("@/theme/colors", () => ({
  colors: new Proxy(
    {},
    { get: (_target, key) => (key === "transparent" ? "transparent" : "#808080") },
  ),
}));
jest.mock("@/lib/use-unread-notifications", () => ({ useUnreadNotificationCount: () => 0 }));
jest.mock("@/lib/fold-region", () => ({ useBookCrease: () => null }));
jest.mock("@/lib/vertical-bar-edge", () => ({
  ...jest.requireActual("@/lib/vertical-bar-edge"),
  useVerticalBarEdge: () => mockBarEdge,
}));
jest.mock("expo-router", () => ({
  Link: require("./mock-link").makeLink(() => {}),
  useFocusEffect: () => {},
  useLocalSearchParams: () => ({}),
  useNavigation: () => ({
    addListener: () => () => {},
    isFocused: () => true,
    setOptions: mockSetOptions,
  }),
  useRouter: () => ({ push: jest.fn(), setParams: jest.fn() }),
  useScrollToTop: () => {},
}));
jest.mock("expo-router/stack", () => ({
  __esModule: true,
  default: { Screen: () => null, Toolbar: Object.assign(() => null, { View: () => null }) },
}));
// The iOS build mounts each pane as a native stack; jest renders its contract: the host's props.
jest.mock("@/components/pane-native-stack", () => ({
  NATIVE_PANE_STACK: true,
  PaneNativeStack: (props: {
    enabled: boolean;
    rootOptions: Record<string, unknown>;
    children: unknown;
  }) => {
    mockPanes.push(props);
    const { HeaderHeightContext } = require("expo-router/react-navigation");
    const { createElement } = require("react");
    // The pane's own bar height, as the native stack provides it to its screen.
    return createElement(HeaderHeightContext.Provider, { value: 96 }, props.children);
  },
}));
jest.mock("@/components/header-inset-section-list", () => {
  const actual = jest.requireActual("@/components/header-inset-section-list");
  return {
    HeaderInsetSectionList: (props: Record<string, unknown>) => {
      mockListProps = props;
      return actual.HeaderInsetSectionList(props);
    },
  };
});
jest.mock("@/components/schedule-detail-screen", () => ({
  ScheduleDetailScreen: () => null,
}));
jest.mock("@/lib/api", () => ({ ApiError: class ApiError extends Error {}, apiFetch: jest.fn() }));
jest.mock("@/lib/me-context", () => ({
  useMeContext: () => ({ me: { id: 1, capabilities: [] } }),
}));
jest.mock("@/lib/use-android-top-inset", () => ({ useAndroidTopInset: () => 0 }));

import ScheduleScreen from "@/app/(tabs)/schedule";
import { apiFetch } from "@/lib/api";
import { renderMobile } from "./render";

function setWindow(width: number, height: number) {
  const metrics = { width, height, scale: 2, fontScale: 1 };
  Dimensions.set({ window: metrics, screen: metrics });
}

beforeEach(() => {
  mockSetOptions.mockClear();
  mockPanes = [];
  (apiFetch as jest.Mock).mockResolvedValue({
    items: [
      {
        id: 1,
        title: "Comida Sábado",
        audiences: [],
        type: "meal",
        startsAt: "2026-07-04T12:00:00.000Z",
        endsAt: "2026-07-04T13:00:00.000Z",
      },
    ],
  });
  setWindow(1180, 820);
});
afterEach(() => {
  setWindow(390, 844);
  mockBarEdge = null;
});

describe("schedule list pane as a native stack (H4, H55)", () => {
  it("hides the route header and gives the list pane the title, filter and native search", async () => {
    await renderMobile(<ScheduleScreen />);

    expect(mockSetOptions).toHaveBeenLastCalledWith({
      headerSearchBarOptions: undefined,
      headerShown: false,
    });
    const list = mockPanes.find((pane) => "headerSearchBarOptions" in pane.rootOptions);
    expect(list?.enabled).toBe(true);
    const options = list?.rootOptions as {
      headerSearchBarOptions: { placement: string };
      unstable_headerRightItems: () => { type: string }[];
    };
    expect(options.headerSearchBarOptions.placement).toBe("integratedButton");
    expect(options.unstable_headerRightItems().map((item) => item.type)).toEqual(["menu"]);
  });

  it("keeps the alerts and add items in the detail pane bar", async () => {
    await renderMobile(<ScheduleScreen />);

    const detail = mockPanes.find((pane) => !("headerSearchBarOptions" in pane.rootOptions));
    const items = (
      detail?.rootOptions as { unstable_headerRightItems: () => unknown[] }
    ).unstable_headerRightItems();
    expect(items.length).toBeGreaterThan(0);
  });

  it("keeps the route header hidden and the detail bar items with a system column", async () => {
    mockBarEdge = "right";
    await renderMobile(<ScheduleScreen />);

    expect(mockSetOptions).toHaveBeenLastCalledWith(
      expect.objectContaining({ headerShown: false }),
    );
    const detail = mockPanes.find((pane) => !("headerSearchBarOptions" in pane.rootOptions));
    const items = (
      detail?.rootOptions as { unstable_headerRightItems: () => unknown[] }
    ).unstable_headerRightItems();
    expect(items.length).toBeGreaterThan(0);
  });

  it("insets the list by the pane bar so the pinned date sits right under it", async () => {
    await renderMobile(<ScheduleScreen />);

    expect(mockListProps.topInset).toBe(96);
    expect(mockListProps.stickySectionHeadersEnabled).toBe(true);
  });

  it("draws the pinned date without a solid background so only the edge blur sits behind it", async () => {
    await renderMobile(<ScheduleScreen />);

    const render = mockListProps.renderSectionHeader as (info: { section: { title: string } }) => {
      props: { style: { backgroundColor?: unknown } };
    };
    const header = render({ section: { title: "Monday, October 12" } });
    expect(header.props.style.backgroundColor).toBe("transparent");
  });

  it("keeps the route header in a compact window", async () => {
    setWindow(390, 844);
    await renderMobile(<ScheduleScreen />);

    expect(mockSetOptions).toHaveBeenLastCalledWith(expect.objectContaining({ headerShown: true }));
    expect(mockPanes.every((pane) => !pane.enabled)).toBe(true);
  });
});
