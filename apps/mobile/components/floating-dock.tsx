import { type ReactNode, useLayoutEffect, useRef, useState } from "react";
import { type StyleProp, useWindowDimensions, View, type ViewStyle } from "react-native";
import { ActivityBackdrop } from "@/components/activity-hero";
import { EDGE_FADE, TopEdgeBlur } from "@/components/top-edge-blur";
import { zIndex } from "@/theme/tokens";

/** Room the content leaves at its end, so the last line stops clear of the soft edge. */
export const dockClearance = (height: number) => height + EDGE_FADE;

/**
 * H55: actions fixed at the bottom of a page, with the content scrolling under one soft edge.
 * Goes beside the scroll view, inside the view that shrinks for the keyboard; the scroll content
 * pads its end by `dockClearance(height)`.
 */
export function FloatingDock({
  wash,
  height,
  onHeight,
  style,
  children,
}: {
  /** The wash of the page; none on a plain one. */
  wash?: string;
  height: number;
  onHeight: (height: number) => void;
  style?: StyleProp<ViewStyle>;
  children: ReactNode;
}) {
  const dock = useRef<View>(null);
  const window = useWindowDimensions();
  const [below, setBelow] = useState(0);
  // Before the first paint, or content centered above the dock jumps once it is measured.
  useLayoutEffect(() => {
    dock.current?.measure?.((_x, _y, _width, measured) => {
      if (measured > 0) onHeight(measured);
    });
  }, [onHeight]);
  return (
    <>
      <TopEdgeBlur
        dark={wash !== undefined}
        edge="bottom"
        height={dockClearance(height)}
        below={below}
        backdrop={wash === undefined ? <View /> : <ActivityBackdrop dark type={wash} vivid />}
      />
      <View
        ref={dock}
        testID="floating-dock"
        pointerEvents="box-none"
        onLayout={(event) => {
          onHeight(event.nativeEvent.layout.height);
          dock.current?.measureInWindow?.((_x, y, _width, measured) =>
            setBelow(Math.max(0, window.height - y - measured)),
          );
        }}
        style={[style, { bottom: 0, position: "absolute", zIndex: zIndex.bandControl }]}
      >
        {children}
      </View>
    </>
  );
}
