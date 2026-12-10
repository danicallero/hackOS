import type { ReactElement } from "react";
import { ScrollViewMarker } from "react-native-screens/experimental";
import { isRealLiquidGlassAvailable } from "@/components/glass-view";

/**
 * Marks a screen's scroll view for iOS 26's soft top scroll edge, as Schedule's `ScrollEdges`: the
 * system diffuses what passes under the bar in the colour beneath it, so no custom blur band is
 * drawn there (`ScrollBarTitle` omits its own on glass). The screen needs a native, transparent
 * header region for the effect to have a bar to attach to; screens that hide the native header
 * keep `TopEdgeBlur`.
 */
export function ScrollEdge({
  children,
  enabled = true,
  active = true,
}: {
  children: ReactElement;
  /** A screen without a native header region keeps its own band. */
  enabled?: boolean;
  /** False at rest: nothing is under the bar yet, so the page shows no edge effect at all. */
  active?: boolean;
}) {
  if (!enabled || process.env.EXPO_OS !== "ios") return children;
  return (
    <ScrollViewMarker style={{ flex: 1 }} scrollEdgeEffects={{ top: active ? "soft" : "hidden" }}>
      {children}
    </ScrollViewMarker>
  );
}

/** Whether this platform draws the system's scroll edge itself, so a custom band is not drawn. */
export function hasNativeScrollEdge(): boolean {
  return process.env.EXPO_OS === "ios" && isRealLiquidGlassAvailable();
}
