/** Shared doubles for tests that render the `RouterTabs` shell. Use from `jest.mock` factories. */

import type React from "react";

export function expoRouterUiMock() {
  const ReactLib = require("react");
  const Native = jest.requireActual("react-native");
  const container = ({ children }: { children: unknown }) =>
    ReactLib.createElement(Native.View, null, children);
  const TabTrigger = ReactLib.forwardRef(
    ({ children, asChild }: { children: unknown; asChild?: boolean }, _ref: unknown) =>
      asChild && ReactLib.isValidElement(children)
        ? ReactLib.cloneElement(children as React.ReactElement<{ isFocused?: boolean }>, {
            isFocused: false,
          })
        : ReactLib.createElement(Native.View, null, children),
  );
  return {
    TabList: container,
    TabSlot: () => ReactLib.createElement(Native.View),
    Tabs: container,
    TabTrigger,
    useTabTrigger: () => ({ getTrigger: () => undefined, switchTab: jest.fn() }),
  };
}

export function gestureHandlerMock() {
  const ReactLib = require("react");
  const Native = jest.requireActual("react-native");
  const chainable = (): Record<string, () => unknown> =>
    new Proxy({}, { get: () => () => chainable() });
  const container = ({ children }: { children: unknown }) =>
    ReactLib.createElement(Native.View, null, children);
  return {
    GestureHandlerRootView: container,
    Gesture: { Manual: () => chainable(), Native: () => chainable(), Pan: () => chainable() },
    GestureDetector: container,
  };
}

export const routerTabsTheme = {
  label: "#6c6c70",
  selectedLabel: "#007aff",
  selectedSurface: "#e5f0ff",
  surface: "#ffffff",
  transparent: "transparent",
};
