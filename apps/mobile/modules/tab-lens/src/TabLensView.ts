import { requireNativeView, requireOptionalNativeModule } from "expo";
import type { ComponentType } from "react";
import { type ColorValue, Platform, type ViewProps } from "react-native";

export type TabLensViewProps = ViewProps & {
  /** `testID` of the sibling view holding the tab cells. */
  cellsTestID: string;
  cellCount: number;
  /** -1 when no direct tab is selected. */
  selectedIndex: number;
  itemHeight: number;
  /** Paints the cells seen through the lens. */
  tint: ColorValue;
  /** Cells that keep their own colors (account photo). */
  untintedCells: number[];
};

/**
 * H55 (#1360): iOS-only; null elsewhere and on a binary built before the module
 * existed, so the tab bar keeps its JS lens. Callers also check Liquid Glass (iOS 26+).
 */
export const TabLensView: ComponentType<TabLensViewProps> | null =
  Platform.OS === "ios" && requireOptionalNativeModule("TabLens")
    ? requireNativeView<TabLensViewProps>("TabLens")
    : null;
