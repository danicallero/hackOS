/**
 * H55 (#1360): a system tab selection must run the same press as the hidden
 * TabTrigger cell.
 */

jest.mock("@/modules/system-tab-bar", () => {
  const ReactLib = require("react");
  const Native = jest.requireActual("react-native");
  const view = (testID: string) => (props: object) =>
    ReactLib.createElement(Native.View, { ...props, testID });
  return { SystemSideBarView: view("system-side-bar"), SystemTabBarView: view("system-bar") };
});
let mockBarEdge: "right" | null = null;
jest.mock("@/lib/vertical-bar-edge", () => ({ useVerticalBarEdge: () => mockBarEdge }));
jest.mock("expo-router", () => ({
  Color: { android: {}, ios: {} },
  usePathname: () => "/(tabs)/schedule",
}));
jest.mock("expo-router/ui", () => require("./router-tabs-mocks").expoRouterUiMock());
jest.mock("expo-glass-effect", () => ({
  GlassView: (props: object) => {
    const ReactLib = require("react");
    const Native = jest.requireActual("react-native");
    return ReactLib.createElement(Native.View, props);
  },
  isLiquidGlassAvailable: () => true,
}));
jest.mock("react-native-gesture-handler", () =>
  require("./router-tabs-mocks").gestureHandlerMock(),
);
jest.mock("react-native-reanimated", () => require("./reanimated-mock").reanimatedMock());

import { act, screen } from "@testing-library/react-native";
import type { Href } from "expo-router";
import { View } from "react-native";
import { RouterTabs } from "@/components/router-tabs";
import { SideRegionProvider } from "@/lib/side-region";
import { renderMobile } from "./render";
import { routerTabsTheme } from "./router-tabs-mocks";

const tabs = ["Schedule", "Scanner"].map((label) => ({
  href: `/(tabs)/${label.toLowerCase()}` as Href,
  icon: <View />,
  label,
  name: label.toLowerCase(),
  system: { selectedSymbol: "calendar", symbol: "calendar" },
}));

describe("system tab bar", () => {
  it("gets the direct tabs and reports a selection as that tab's press", async () => {
    const onTabPress = jest.fn();
    await renderMobile(
      <RouterTabs onTabPress={onTabPress} tabs={tabs} testID="bar" theme={routerTabsTheme} />,
    );

    const bar = screen.getByTestId("system-bar");
    expect(bar.props.selectedIndex).toBe(0);
    expect(bar.props.items.map((item: { title: string }) => item.title)).toEqual([
      "Schedule",
      "Scanner",
    ]);

    await act(async () => bar.props.onTabPress({ nativeEvent: { index: 1 } }));
    expect(onTabPress).toHaveBeenCalledWith(expect.objectContaining({ name: "scanner" }), false);
  });

  it("leaves the page beside the bar its touches (#1974)", async () => {
    await renderMobile(<RouterTabs tabs={tabs} testID="bar" theme={routerTabsTheme} />);

    for (const layer of ["bar-horizontal", "bar-direct-group"])
      expect(screen.getByTestId(layer).props.pointerEvents).toBe("box-none");
  });

  it("puts the overflow 8 pt beside the glass, as tall as it is", async () => {
    await renderMobile(
      <RouterTabs overflow={<View />} tabs={tabs} testID="bar" theme={routerTabsTheme} />,
    );

    await act(async () =>
      screen.getByTestId("system-bar").props.onGlassLayout({
        nativeEvent: { height: 44, width: 570, x: 200, y: 0 },
      }),
    );

    expect(screen.getByTestId("bar-overflow-group")).toHaveStyle({
      height: 44,
      left: 778,
      width: 44,
    });
  });

  it("hands the foldable column and its overflow to the system side bar", async () => {
    mockBarEdge = "right";
    const onSelect = jest.fn();
    await renderMobile(
      <SideRegionProvider value={{ edge: "right", size: 84 }}>
        <RouterTabs
          overflow={<View />}
          systemOverflow={{
            items: [],
            onSelect,
            selected: false,
            symbol: "ellipsis",
            testID: "others",
            title: "Others",
          }}
          tabs={tabs}
          testID="bar"
          theme={routerTabsTheme}
        />
      </SideRegionProvider>,
    );
    mockBarEdge = null;

    const bar = screen.getByTestId("system-side-bar");
    await act(async () => bar.props.onOverflowSelect({ nativeEvent: { id: "contacts" } }));
    expect(onSelect).toHaveBeenCalledWith("contacts");
    expect(screen.queryByTestId("system-bar")).toBeNull();
  });

  it("takes the bar away when the screen is a task of its own", async () => {
    await renderMobile(<RouterTabs hidden tabs={tabs} testID="bar" theme={routerTabsTheme} />);

    expect(screen.queryByTestId("system-bar")).toBeNull();
    expect(screen.queryAllByRole("tab")).toHaveLength(0);
  });

  it("keeps the JS cells when a tab has nothing the system bar can draw", async () => {
    await renderMobile(
      <RouterTabs
        tabs={[{ ...tabs[0]!, system: undefined }]}
        testID="bar"
        theme={routerTabsTheme}
      />,
    );

    expect(screen.queryByTestId("system-bar")).toBeNull();
    expect(screen.getByRole("tab")).toBeTruthy();
  });
});
