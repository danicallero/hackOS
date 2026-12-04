/**
 * H55 (#1360): with Liquid Glass the direct group is the system tab bar; a system
 * selection runs the same press as the hidden TabTrigger cell.
 */

jest.mock("@/modules/system-tab-bar", () => {
  const ReactLib = require("react");
  const Native = jest.requireActual("react-native");
  return {
    SystemTabBarView: (props: object) =>
      ReactLib.createElement(Native.View, { ...props, testID: "system-bar" }),
  };
});
jest.mock("expo-router", () => ({ usePathname: () => "/(tabs)/schedule" }));
jest.mock("expo-router/ui", () => require("./router-tabs-mocks").expoRouterUiMock());
jest.mock("expo-glass-effect", () => ({
  GlassView: ({ children }: { children: unknown }) => {
    const ReactLib = require("react");
    const Native = jest.requireActual("react-native");
    return ReactLib.createElement(Native.View, null, children);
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
