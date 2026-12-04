/**
 * H55 (#1360): on iOS with Liquid Glass the pressed lens is the native view; the
 * tab cells stay the same accessible Pressables it only draws over.
 */

import type React from "react";

jest.mock("@/modules/tab-lens", () => {
  const ReactLib = require("react");
  const Native = jest.requireActual("react-native");
  return {
    TabLensView: (props: object) =>
      ReactLib.createElement(Native.View, { ...props, testID: "native-lens" }),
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
    Gesture: { Manual: () => chainable(), Pan: () => chainable() },
    GestureDetector: ({ children }: { children: unknown }) =>
      ReactLib.createElement(Native.View, null, children),
  };
});
jest.mock("react-native-reanimated", () => require("./reanimated-mock").reanimatedMock());

import { screen } from "@testing-library/react-native";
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
const tabs = ["Schedule", "Scanner", "Account"].map((label) => ({
  href: `/(tabs)/${label.toLowerCase()}` as Href,
  icon: <View />,
  keepsIconColors: label === "Account",
  label,
  name: label.toLowerCase(),
}));

describe("native tab lens", () => {
  it("covers the cells it magnifies and leaves picture icons untinted", async () => {
    await renderMobile(<RouterTabs tabs={tabs} testID="bar" theme={theme} />);

    const lens = screen.getByTestId("native-lens");
    expect(lens.props).toMatchObject({
      cellCount: 3,
      cellsTestID: "bar-cells",
      pointerEvents: "none",
      selectedIndex: 0,
      tint: theme.selectedLabel,
      untintedCells: [2],
    });
    expect(screen.getByTestId("bar-cells")).toBeTruthy();
    expect(screen.getAllByRole("tab")).toHaveLength(3);
  });
});
