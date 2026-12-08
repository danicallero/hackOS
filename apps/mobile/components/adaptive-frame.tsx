import type { ComponentType, ReactNode } from "react";
import { type ColorValue, useWindowDimensions, View } from "react-native";
import { SafeAreaProvider, useSafeAreaInsets } from "react-native-safe-area-context";
import { isRealLiquidGlassAvailable } from "@/components/glass-view";
import { isIPadAppOnMac } from "@/lib/apple-platform";
import { bookCrease, useDivisionRegion } from "@/lib/fold-region";
import { SideRegionProvider, sideRegionForInsets } from "@/lib/side-region";
import { useSideInsets } from "@/lib/vertical-bar-edge";
import { isTabletLandscapeWindow } from "@/lib/window-size";
import { colors } from "@/theme/colors";
import { readableContentWidth } from "@/theme/layout";

/**
 * Lays the navigator out in the space the app really has:
 *
 * - With `padSides` (sheets and modals) horizontal safe-area insets are applied
 *   here, on each edge independently. On a foldable iPhone the system status
 *   indicators and the Dynamic Island run down one side (the insets are
 *   asymmetric and follow the pose), and a plain `ScrollView` never insets for
 *   them, so content would slide under them. The background still fills the
 *   whole display. Children then get their own `SafeAreaProvider`, so what they
 *   read is only the inset that is left.
 * - The root navigator passes `padSides={false}`: its screens pad themselves
 *   (`contentStyle`), and the tab layout keeps the side column free for its bar.
 * - Large landscape windows give the root navigator the full window. Reading
 *   limits belong to its panes; sheets keep their own content cap.
 *
 * The tree is the same at every width and every pose (only styles change), so
 * folding, unfolding or resizing never remounts the navigator or loses a draft.
 */
export function AdaptiveFrame({
  children,
  padSides = true,
  fill = false,
  background = colors.background,
}: {
  children: ReactNode;
  padSides?: boolean;
  /** `transparent` when the caller paints a backdrop behind the frame that must run under the side padding. */
  background?: ColorValue;
  /** The screens paint their own full-bleed backdrop and center their content themselves. */
  fill?: boolean;
}) {
  const safeInsets = useSafeAreaInsets();
  const windowSideInsets = useSideInsets();
  // The root frame (`padSides` false) lays out beside the system's column and fold. Every other
  // frame is a sheet or modal: its own presentation, whose safe area is already right, so it
  // must not inherit the window's vertical-bar column or fold.
  const root = !padSides;
  const sideInsets = root ? windowSideInsets : safeInsets;
  const insets = { ...safeInsets, left: sideInsets.left, right: sideInsets.right };
  const { width, height } = useWindowDimensions();
  // A fold running top to bottom (book pose) is a crease, not a wall: the root navigator spans
  // both pages and the screens that have a list and a detail put them on either side of it
  // (`listDetailLayout`).
  const windowFold = useDivisionRegion();
  const fold = root ? windowFold : null;
  const book = bookCrease(fold) !== null;
  // A fold running across the display (laptop or tabletop pose) is not avoided either: the whole
  // display stays available, so lists scroll and bars sit at the real bottom edge.
  const columnWidth =
    fill || (root && (book || isIPadAppOnMac() || isTabletLandscapeWindow(width, height)))
      ? width
      : readableContentWidth(width);
  return (
    <View
      style={{
        alignItems: "center",
        backgroundColor: background,
        flex: 1,
        paddingLeft: padSides ? insets.left : 0,
        paddingRight: padSides ? insets.right : 0,
      }}
    >
      <View
        style={{
          flex: 1,
          maxWidth: columnWidth,
          width: "100%",
        }}
      >
        <SideRegionProvider value={sideRegionForInsets(insets)}>
          {padSides ? (
            <SafeAreaProvider
              initialMetrics={{
                frame: { x: 0, y: 0, width: width - insets.left - insets.right, height },
                insets: { top: insets.top, bottom: insets.bottom, left: 0, right: 0 },
              }}
            >
              {children}
            </SafeAreaProvider>
          ) : (
            children
          )}
        </SideRegionProvider>
      </View>
    </View>
  );
}

/**
 * A native modal sheet is its own view controller: the system gives it its own
 * safe area (on the outer display a sheet's toolbar stands in a side column) and
 * the app-level insets do not describe it. Measure the sheet itself, then frame it.
 */
export function SheetFrame({ children, fill }: { children: ReactNode; fill?: boolean }) {
  const parent = useSafeAreaInsets();
  const { width, height } = useWindowDimensions();
  return (
    <SafeAreaProvider
      initialMetrics={{
        frame: { x: 0, y: 0, width, height },
        insets: { top: parent.top, bottom: parent.bottom, left: parent.left, right: parent.right },
      }}
    >
      <AdaptiveFrame fill={fill}>{children}</AdaptiveFrame>
    </SafeAreaProvider>
  );
}

/** Route wrapper for screens presented as native modal sheets. */
export function withSheetFrame<Props extends object>(
  Screen: ComponentType<Props>,
  { fill = false }: { fill?: boolean } = {},
) {
  function Framed(props: Props) {
    return (
      <SheetFrame fill={fill}>
        <Screen {...props} />
      </SheetFrame>
    );
  }
  Framed.displayName = `SheetFrame(${Screen.displayName ?? Screen.name ?? "Screen"})`;
  return Framed;
}

/**
 * Route wrapper for a sheet with a native header (H55): on Liquid Glass iOS the
 * scroll view stays the screen's direct child, so the header's automatic inset
 * and scroll edge track it; elsewhere the sheet is framed as `withSheetFrame`.
 */
export function withNativeHeaderSheet<Props extends object>(Screen: ComponentType<Props>) {
  const Framed = withSheetFrame(Screen);
  function Route(props: Props) {
    return process.env.EXPO_OS === "ios" && isRealLiquidGlassAvailable() ? (
      <Screen {...props} />
    ) : (
      <Framed {...props} />
    );
  }
  Route.displayName = `NativeHeaderSheet(${Screen.displayName ?? Screen.name ?? "Screen"})`;
  return Route;
}
