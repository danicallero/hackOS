import { requireNativeView, requireOptionalNativeModule } from "expo";
import { useWindowDimensions } from "react-native";
import { isRealLiquidGlassAvailable } from "@/components/glass-view";
import type { ReadingColumn } from "@/theme/layout-participant";
import { COMPACT_MAX_WIDTH } from "@/theme/window-size";

const NativeBarColumn =
  process.env.EXPO_OS === "ios" && requireOptionalNativeModule("BarColumn")
    ? requireNativeView<{ trailingInset: number }>("BarColumn")
    : null;

/** Where UIKit ends the items of a tablet's bar, from the trailing edge of the safe area. */
const NATIVE_ITEMS_END = 10;

/**
 * H55: on a tablet, how far the native bar's buttons stand in from the window's edge to end with the
 * rows of `column`. None where the bar is not the page's own or a client was built without the
 * module.
 */
export function useBarColumnInset(column: ReadingColumn, ownBar: boolean): number {
  const { width, height } = useWindowDimensions();
  const tablet = Math.min(width, height) >= COMPACT_MAX_WIDTH;
  return NativeBarColumn && ownBar && tablet && isRealLiquidGlassAvailable()
    ? Math.max(0, column.lead - NATIVE_ITEMS_END)
    : 0;
}

export function BarColumn({ inset }: { inset: number }) {
  return NativeBarColumn ? <NativeBarColumn trailingInset={inset} /> : null;
}
