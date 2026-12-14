import { createContext, useContext } from "react";
import { Platform, useWindowDimensions } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { isIPadAppOnMac } from "@/lib/apple-platform";
import { useVerticalBarEdge } from "@/lib/fold-region";
import { navigationSideInsets } from "@/lib/side-region";

export { useVerticalBarEdge };

/** Set by a surface that already sits inside the side column, so its controls do not offset twice. */
export const SideInsetsAppliedContext = createContext(false);

/**
 * Set by a full-window surface that keeps itself on one page of a book pose: the insets its
 * controls and content respect instead of the window's, so nothing straddles the hinge.
 */
export const SurfaceInsetsContext = createContext<{ left: number; right: number } | null>(null);

/** The top offset of floating controls on a full-screen card: clear of the status bar and, beside a side column, of the display's rounded corner. */
export function useCardChromeTop(): number {
  const insets = useSafeAreaInsets();
  const side = useSideInsets();
  return insets.top + 18 + (side.left > 0 || side.right > 0 ? CORNER_ALLOWANCE : 0);
}

const CORNER_ALLOWANCE = 12;

/** Safe-area insets plus the vertical-bar column the insets do not report. Root-level use only. */
export function useSideInsets(): { left: number; right: number } {
  const insets = useSafeAreaInsets();
  const edge = useVerticalBarEdge();
  const window = useWindowDimensions();
  const applied = useContext(SideInsetsAppliedContext);
  const surface = useContext(SurfaceInsetsContext);
  if (applied) return { left: 0, right: 0 };
  if (surface) return surface;
  // H55: macOS can report a vertical bar trait that places a UITabBarController at the top.
  if (isIPadAppOnMac()) return { left: 0, right: 0 };
  return navigationSideInsets(
    insets,
    edge,
    window,
    Platform.OS,
    Platform.OS === "ios" && Platform.isPad,
  );
}

/**
 * H4: where a full-screen surface's close control goes. Beside a vertical bar it is centred in the
 * system's column, like a native bar item; otherwise it keeps the page's leading corner.
 */
export function useCloseControlPlacement(
  size: number,
  inset: number,
): { left: number } | { right: number } {
  const side = useSideInsets();
  if (side.right > 0) return { right: Math.max(0, (side.right - size) / 2) };
  return { left: inset + side.left };
}
