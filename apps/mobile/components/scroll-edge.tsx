import type { ReactElement } from "react";
import { ScrollViewMarker } from "react-native-screens/experimental";
import { isRealLiquidGlassAvailable } from "@/components/glass-view";

/**
 * iOS 26 soft scroll edge: needs a native transparent header; screens that hide it keep
 * `TopEdgeBlur`.
 */
export function ScrollEdge({
  children,
  enabled = true,
  active = true,
}: {
  children: ReactElement;
  enabled?: boolean;
  active?: boolean;
}) {
  if (!enabled || process.env.EXPO_OS !== "ios") return children;
  return (
    <ScrollViewMarker style={{ flex: 1 }} scrollEdgeEffects={{ top: active ? "soft" : "hidden" }}>
      {children}
    </ScrollViewMarker>
  );
}

export function hasNativeScrollEdge(): boolean {
  return process.env.EXPO_OS === "ios" && isRealLiquidGlassAvailable();
}
