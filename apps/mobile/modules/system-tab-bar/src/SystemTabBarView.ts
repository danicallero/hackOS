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

export type SystemTabBarViewProps = ViewProps & {
  items: SystemTabBarItem[];
  /** -1 when no direct tab is selected. */
  selectedIndex: number;
  tint: ColorValue;
  colorScheme: "auto" | "light" | "dark";
  onTabPress: (event: NativeSyntheticEvent<{ index: number }>) => void;
};

/**
 * H55 (#1360): iOS-only; null elsewhere and on a binary built before the module
 * existed, so the tab bar keeps its JS cells. Callers also check Liquid Glass (iOS 26+).
 */
export const SystemTabBarView: ComponentType<SystemTabBarViewProps> | null =
  Platform.OS === "ios" && requireOptionalNativeModule("SystemTabBar")
    ? requireNativeView<SystemTabBarViewProps>("SystemTabBar")
    : null;
