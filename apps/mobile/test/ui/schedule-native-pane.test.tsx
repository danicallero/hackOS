import { act, waitFor } from "@testing-library/react-native";
import type { ComponentType, ReactElement } from "react";
import { Animated, Dimensions, SectionList, StyleSheet, Text } from "react-native";

const mockSetOptions = jest.fn();
const mockNotificationLoad = jest.fn();
let mockRunFocus = false;
let mockHeaderMeasured = true;
let mockBarHeight = 96;
let mockBarEdge: "left" | "right" | null = null;
let mockListProps: Record<string, unknown> = {};
let mockScrollMarkers = 0;
jest.mock("@/components/saved-translation-review", () => ({
  useSavedTranslationReview: () => ({ offer: jest.fn(), review: null }),
}));
jest.mock("react-native-screens/experimental", () => ({
  ScrollViewMarker: ({ children }: { children: unknown }) => {
    mockScrollMarkers += 1;
    return children;
  },
}));
let mockPanes: {
  enabled: boolean;
  rootOptions: Record<string, unknown>;
}[] = [];

jest.mock("expo", () => {
  const actual = jest.requireActual("expo");
  const { View } = jest.requireActual("react-native");
  // Any other component than `View`, which stands for a build without the module.
  const NativeDate = (props: object) =>
    require("react").createElement(View, { ...props, testID: "native-date" });
  return {
    ...actual,
    requireOptionalNativeModule: (name: string) =>
      name === "ScrollEdgeContainer" ? {} : actual.requireOptionalNativeModule(name),
    requireNativeView: (name: string) =>
      name === "ScrollEdgeContainer" ? NativeDate : actual.requireNativeView(name),
  };
});
jest.mock("@/theme/apple-platform", () => ({ isIPadAppOnMac: () => false }));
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
jest.mock("@/lib/use-schedule-notifications", () => ({
  ...jest.requireActual("@/lib/use-schedule-notifications"),
  useScheduleNotifications: () => ({ ready: false, error: null, load: mockNotificationLoad }),
}));
jest.mock("@/lib/use-unread-notifications", () => ({ useUnreadNotificationCount: () => 0 }));
jest.mock("@/theme/fold-region", () => ({
  ...jest.requireActual("@/theme/fold-region"),
  useBookCrease: () => null,
}));
jest.mock("@/lib/vertical-bar-edge", () => ({
  ...jest.requireActual("@/lib/vertical-bar-edge"),
  useVerticalBarEdge: () => mockBarEdge,
}));
jest.mock("expo-router", () => ({
  Link: require("./mock-link").makeLink(() => {}),
  useFocusEffect: (callback: () => undefined | (() => void)) => {
    require("react").useEffect(() => (mockRunFocus ? callback() : undefined), [callback]);
  },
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
    const {
      NativeHeaderHeightMeasuredContext,
    } = require("expo-router/build/react-navigation/native-stack/utils/useAnimatedHeaderHeight");
    const { createElement } = require("react");
    // The pane's own bar height, as the native stack provides it to its screen.
    return createElement(
      NativeHeaderHeightMeasuredContext.Provider,
      { value: mockHeaderMeasured },
      createElement(HeaderHeightContext.Provider, { value: mockBarHeight }, props.children),
    );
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
import { paintedSpan } from "./painted-span";
import { renderMobile } from "./render";

function setWindow(width: number, height: number) {
  const metrics = { width, height, scale: 2, fontScale: 1 };
  Dimensions.set({ window: metrics, screen: metrics });
}

beforeEach(() => {
  mockSetOptions.mockClear();
  mockRunFocus = false;
  mockHeaderMeasured = true;
  mockBarHeight = 96;
  mockListProps = {};
  mockPanes = [];
  mockScrollMarkers = 0;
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
  // The mocked navigation is one for the route and for the pane, so the route's options are the
  // ones that hide its header.
  const routeOptions = () =>
    mockSetOptions.mock.calls.map(([options]) => options).filter((o) => o.headerShown === false);
  const listOptions = () =>
    mockSetOptions.mock.calls.map(([options]) => options).findLast((o) => o.headerSearchBarOptions);
  const detailItems = () => {
    const detail = mockPanes.findLast((pane) => "unstable_headerRightItems" in pane.rootOptions);
    return (
      detail?.rootOptions as { unstable_headerRightItems: () => unknown[] }
    ).unstable_headerRightItems();
  };

  it("hides the route header and gives the list pane its name, filter and native search", async () => {
    await renderMobile(<ScheduleScreen />);

    expect(routeOptions().at(-1)).toEqual({
      headerSearchBarOptions: undefined,
      headerShown: false,
    });
    expect(mockPanes.some((pane) => pane.enabled)).toBe(true);
    expect(listOptions().title).toBe("Schedule");
    expect(listOptions().headerSearchBarOptions.placement).toBe("integratedButton");
    expect(
      listOptions()
        .unstable_headerRightItems()
        .map((item: { type: string }) => item.type),
    ).toEqual(["menu"]);
  });

  it("starts the title on the line of the dates and the cards", async () => {
    await renderMobile(<ScheduleScreen />);
    const title = paintedSpan("page-title", 420).left;
    const header = mockListProps.renderSectionHeader as (info: { section: { title: string } }) => {
      props: { horizontalInset: number };
    };
    expect(header({ section: { title: "Today" } }).props.horizontalInset).toBe(title);
  });

  it("hands the open search to the other header when the window changes (#1908)", async () => {
    type Search = {
      onChangeText: (event: { nativeEvent: { text: string } }) => void;
      getInitialText: () => string;
    };
    setWindow(390, 844);
    await renderMobile(<ScheduleScreen />);
    // Cleared each time, so what is read is the search of the header that has just appeared.
    const search = () => {
      const last = mockSetOptions.mock.calls
        .map(([options]) => options)
        .findLast((options) => options.headerSearchBarOptions);
      mockSetOptions.mockClear();
      return last.headerSearchBarOptions as Search;
    };
    const route = search();
    expect(route.getInitialText()).toBe("");
    await act(async () => route.onChangeText({ nativeEvent: { text: "comida" } }));

    await act(async () => setWindow(1180, 820));
    const pane = search();
    expect(pane.getInitialText()).toBe("comida");
    await act(async () => pane.onChangeText({ nativeEvent: { text: "sábado" } }));

    await act(async () => setWindow(390, 844));
    expect(search().getInitialText()).toBe("sábado");
  });

  it("keeps the alerts and add items in the detail pane bar", async () => {
    await renderMobile(<ScheduleScreen />);
    expect(detailItems().length).toBeGreaterThan(0);
  });

  it("keeps the route header hidden and the detail bar items with a system column", async () => {
    mockBarEdge = "right";
    await renderMobile(<ScheduleScreen />);
    expect(routeOptions().length).toBeGreaterThan(0);
    expect(detailItems().length).toBeGreaterThan(0);
  });

  it("waits for the native pane bar measurement before mounting the list", async () => {
    mockHeaderMeasured = false;
    let update = () => {};
    function Screen() {
      const [, setVersion] = require("react").useState(0);
      update = () => setVersion((value: number) => value + 1);
      return <ScheduleScreen />;
    }
    await renderMobile(<Screen />);
    expect(mockListProps.topInset).toBeUndefined();
    // A marker without its scroll view aborts the iOS app (the folded Duo crash).
    expect(mockScrollMarkers).toBe(0);
    mockHeaderMeasured = true;
    await act(async () => update());
    expect(mockListProps.topInset).toBe(96);
    expect(mockScrollMarkers).toBeGreaterThan(0);
  });

  it("insets the list by the pane bar so the pinned date sits right under it", async () => {
    await renderMobile(<ScheduleScreen />);

    expect(mockListProps.topInset).toBe(96);
    expect(mockListProps.stickySectionHeadersEnabled).toBe(true);
  });

  describe("when the bar grows after the list has opened (#1886)", () => {
    async function openUnderShortBar() {
      const now = Date.now();
      (apiFetch as jest.Mock).mockResolvedValue({
        items: [
          {
            id: 1,
            title: "Current activity",
            audiences: [],
            type: "meal",
            startsAt: new Date(now - 60_000).toISOString(),
            endsAt: new Date(now + 60_000).toISOString(),
          },
        ],
      });
      mockRunFocus = true;
      mockBarHeight = 54;
      const scroll = jest
        .spyOn(SectionList.prototype, "scrollToLocation")
        .mockImplementation(() => {});
      let update = () => {};
      function Screen() {
        const [, setVersion] = require("react").useState(0);
        update = () => setVersion((value: number) => value + 1);
        return <ScheduleScreen />;
      }
      await renderMobile(<Screen />);
      await waitFor(() => expect(scroll).toHaveBeenCalledTimes(1));
      expect(scroll).toHaveBeenLastCalledWith(expect.objectContaining({ viewOffset: 62 }));
      const grow = async () => {
        mockBarHeight = 116;
        await act(async () => update());
      };
      return { grow, scroll };
    }

    afterEach(() => jest.restoreAllMocks());

    it("opens on the active card again, below the taller bar", async () => {
      const { grow, scroll } = await openUnderShortBar();
      await grow();
      await waitFor(() => expect(scroll).toHaveBeenCalledTimes(2));
      expect(scroll).toHaveBeenLastCalledWith(
        expect.objectContaining({ animated: false, viewOffset: 124 }),
      );
    });

    it.each([
      "onScrollBeginDrag",
      "onScrollToTop",
    ])("leaves the list alone after %s", async (moved) => {
      const { grow, scroll } = await openUnderShortBar();
      await act(async () => (mockListProps[moved] as () => void)());
      await grow();
      // Longer than the two frames the initial scroll waits for.
      await act(async () => new Promise((resolve) => setTimeout(resolve, 100)));
      expect(mockListProps.topInset).toBe(116);
      expect(scroll).toHaveBeenCalledTimes(1);
    });
  });

  it("reveals the initial activity only after an unmeasured target has been positioned", async () => {
    jest.useFakeTimers();
    mockRunFocus = true;
    const now = Date.now();
    (apiFetch as jest.Mock).mockResolvedValue({
      items: [
        {
          id: 1,
          title: "Current activity",
          audiences: [],
          type: "meal",
          startsAt: new Date(now - 60_000).toISOString(),
          endsAt: new Date(now + 60_000).toISOString(),
        },
      ],
    });
    const scroll = jest
      .spyOn(SectionList.prototype, "scrollToLocation")
      .mockImplementationOnce(() => {
        (
          mockListProps.onScrollToIndexFailed as (info: {
            averageItemLength: number;
            index: number;
          }) => void
        )({
          averageItemLength: 80,
          index: 20,
        });
      })
      .mockImplementation(() => {});
    // UIKit ignores for good a date pinned while its list is transparent (#1989).
    const dateSeesTheList = () => {
      const renderHeader = mockListProps.renderSectionHeader as (info: {
        section: { title: string };
      }) => { props: { listShown: boolean } };
      return renderHeader({ section: { title: "Today" } }).props.listShown;
    };
    try {
      await renderMobile(<ScheduleScreen />);
      expect(mockListProps.style).toEqual({ opacity: 0 });
      expect(dateSeesTheList()).toBe(false);
      await act(async () => {
        jest.advanceTimersByTime(60);
      });
      expect(scroll).toHaveBeenCalledTimes(1);
      expect(mockListProps.style).toEqual({ opacity: 0 });
      await act(async () => {
        jest.advanceTimersByTime(250);
      });
      expect(scroll).toHaveBeenCalledTimes(2);
      expect(mockListProps.style).toEqual({ opacity: 1 });
      expect(dateSeesTheList()).toBe(true);
    } finally {
      scroll.mockRestore();
      jest.useRealTimers();
    }
  });

  it("paints nothing behind the pinned date, so only the system's edge is there", async () => {
    await renderMobile(<ScheduleScreen />);

    const render = mockListProps.renderSectionHeader as (info: {
      section: { title: string };
    }) => ReactElement;
    const { getByTestId } = await renderMobile(
      render({ section: { title: "Monday, October 12" } }),
    );
    const date = getByTestId("native-date");
    expect(date.props.ground).toBeUndefined();
    expect(StyleSheet.flatten(date.props.style).backgroundColor).toBeUndefined();
  });

  it("leaves the pinned date to the native module, whatever inset React Native last scrolled by (#2018)", async () => {
    await renderMobile(<ScheduleScreen />);

    const Header = mockListProps.StickyHeaderComponent as ComponentType<Record<string, unknown>>;
    // A Duo unfolding: the bar reports 140 pt, then 82, and the list ends 58 pt off for React Native.
    const { getByText, toJSON } = await renderMobile(
      <Header scrollAnimatedValue={new Animated.Value(58)} nextHeaderLayoutY={400}>
        <Text>Today</Text>
      </Header>,
    );
    expect(getByText("Today")).toBeTruthy();
    expect(JSON.stringify(toJSON())).not.toContain("transform");
  });

  it("keeps the route header in a compact window", async () => {
    setWindow(390, 844);
    await renderMobile(<ScheduleScreen />);

    expect(mockSetOptions).toHaveBeenLastCalledWith(expect.objectContaining({ headerShown: true }));
    expect(mockPanes.every((pane) => !pane.enabled)).toBe(true);
  });
});
