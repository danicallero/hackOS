/**
 * H55 (#1360): with Liquid Glass the direct group is the system tab bar; a system
 * selection runs the same press as the hidden TabTrigger cell.
 */

import type React from "react";

jest.mock("@/modules/system-tab-bar", () => {
  const ReactLib = require("react");
  const Native = jest.requireActual("react-native");
  return {
    SystemTabBarView: (props: object) =>
      ReactLib.createElement(Native.View, { ...props, testID: "system-bar" }),
  };
});
jest.mock("expo-router", () => ({ usePathname: () => "/(tabs)/schedule" }));
jest.mock("expo-router/ui", () => {
  const ReactLib = require("react");
  const Native = jest.requireActual("react-native");
  const TabTrigger = ReactLib.forwardRef(
    ({ children, asChild }: { children: unknown; asChild?: boolean }, _ref: unknown) =>
      asChild && ReactLib.isValidElement(children)
        ? ReactLib.cloneElement(children as React.ReactElement<{ isFocused?: boolean }>, {
            isFocused: false,
          })
        : ReactLib.createElement(Native.View, null, children),
  );
  return {
    TabList: ({ children }: { children: unknown }) =>
      ReactLib.createElement(Native.View, null, children),
    TabSlot: () => ReactLib.createElement(Native.View),
    Tabs: ({ children }: { children: unknown }) =>
      ReactLib.createElement(Native.View, null, children),
    TabTrigger,
    useTabTrigger: () => ({ getTrigger: () => undefined, switchTab: jest.fn() }),
  };
});
jest.mock("expo-glass-effect", () => ({
  GlassView: ({ children }: { children: unknown }) => {
    const ReactLib = require("react");
    const Native = jest.requireActual("react-native");
    return ReactLib.createElement(Native.View, null, children);
  },
  isLiquidGlassAvailable: () => true,
}));
jest.mock("react-native-gesture-handler", () => {
  const ReactLib = require("react");
  const Native = jest.requireActual("react-native");
  const chainable = (): Record<string, () => unknown> =>
    new Proxy({}, { get: () => () => chainable() });
  return {
    GestureHandlerRootView: ({ children }: { children: unknown }) =>
      ReactLib.createElement(Native.View, null, children),
    Gesture: { Manual: () => chainable(), Native: () => chainable(), Pan: () => chainable() },
    GestureDetector: ({ children }: { children: unknown }) =>
      ReactLib.createElement(Native.View, null, children),
  };
});
jest.mock("react-native-reanimated", () => require("./reanimated-mock").reanimatedMock());

import { act, screen } from "@testing-library/react-native";
import type { Href } from "expo-router";
import { View } from "react-native";
import { RouterTabs } from "@/components/router-tabs";
import { renderMobile } from "./render";

const theme = {
  label: "#6c6c70",
  selectedLabel: "#007aff",
  selectedSurface: "#e5f0ff",
  surface: "#ffffff",
  transparent: "transparent",
};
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
      <RouterTabs onTabPress={onTabPress} tabs={tabs} testID="bar" theme={theme} />,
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
      <RouterTabs tabs={[{ ...tabs[0]!, system: undefined }]} testID="bar" theme={theme} />,
    );

    expect(screen.queryByTestId("system-bar")).toBeNull();
    expect(screen.getByRole("tab")).toBeTruthy();
  });
});
