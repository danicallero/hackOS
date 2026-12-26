import { HeaderHeightContext } from "expo-router/react-navigation";
import { useContext } from "react";
import { useBarInSideColumn } from "@/lib/side-region";
import { space } from "@/theme/tokens";

/**
 * H22, H55, #1921: where content starts below the bar. Beside a side column the top inset is 0 yet
 * the native bar still stands lower, clear of the display's corner, so there its own height decides
 * and not `below`, which is counted from the inset.
 */
export function useNativeBarClearance(below: number): number {
  const barHeight = useContext(HeaderHeightContext) ?? 0;
  return useBarInSideColumn() ? Math.max(below, barHeight + space.sm) : below;
}
