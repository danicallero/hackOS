import { requireNativeView, requireOptionalNativeModule } from "expo";
import type { ComponentType } from "react";
import { type ColorValue, type NativeSyntheticEvent, Platform, type ViewProps } from "react-native";

export type SystemTabBarItem = {
  title: string;
  /** SF Symbol names. */
  symbol: string;
  selectedSymbol: string;
  testID: string;
  /** A round picture shown instead of the symbol. */
  picture?: { uri: string; headers: Record<string, string>; fallbackUri: string };
};

/** Where the bar's glass stands, in the view's coordinates. */
export type SystemTabBarGlass = { x: number; y: number; width: number; height: number };

type SystemBarProps = ViewProps & {
  items: SystemTabBarItem[];
  /** -1 when no direct tab is selected. */
  selectedIndex: number;
  tint: ColorValue;
  colorScheme: "auto" | "light" | "dark";
  onTabPress: (event: NativeSyntheticEvent<{ index: number }>) => void;
};

export type SystemTabBarViewProps = SystemBarProps & {
  /** Leaves room for a round control 8 pt to the right of the glass. */
  hasAccessory: boolean;
  onGlassLayout: (event: NativeSyntheticEvent<SystemTabBarGlass>) => void;
};

/** The overflow destinations of the side column, behind their own separate tab. */
export type SystemOverflow = {
  title: string;
  /** The ellipsis, or the symbol of the open destination. */
  symbol: string;
  testID: string;
  selected: boolean;
  items: { id: string; title: string; symbol: string; selected: boolean }[];
};

export type SystemSideBarViewProps = SystemBarProps & {
  overflow: SystemOverflow | null;
  onOverflowSelect: (event: NativeSyntheticEvent<{ id: string }>) => void;
};

/**
 * H55 (#1360): iOS-only; null elsewhere and on a binary built before the module
 * existed, so the tab bar keeps its JS cells. Callers also check Liquid Glass (iOS 26+).
 */
function nativeView<Props>(name: string): ComponentType<Props> | null {
  return Platform.OS === "ios" && requireOptionalNativeModule(name)
    ? requireNativeView<Props>(name)
    : null;
}

export const SystemTabBarView = nativeView<SystemTabBarViewProps>("SystemTabBar");
export const SystemSideBarView = nativeView<SystemSideBarViewProps>("SystemSideBar");
