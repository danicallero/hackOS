import type { ReactNode } from "react";
import { StyleSheet, useWindowDimensions, View } from "react-native";
import { useSideInsets } from "@/lib/vertical-bar-edge";
import type { ReadableContentStyle } from "@/theme/layout-participant";

/** H4: every backdrop goes through here so a folded Duo's side column shows no bare strip. */
export function SideBleed({
  children,
  reach = "column",
  edge = "both",
  testID,
}: {
  children: ReactNode;
  testID?: string;
  /** `window`: for a wash in a width-capped frame with no mark to keep in place. */
  reach?: "column" | "window";
  /** `right`: for a pane bordering content on its left. */
  edge?: "both" | "right";
}) {
  const side = useSideInsets();
  // The reported column can be narrower than the strip the system leaves bare, so the wash
  // overshoots a little and the screen clips it.
  const { width: windowWidth } = useWindowDimensions();
  const width = reach === "window" ? windowWidth : 48;
  return (
    <View
      testID={testID}
      pointerEvents="none"
      style={[
        StyleSheet.absoluteFill,
        {
          left: edge === "right" || side.left === 0 ? 0 : -(side.left + width),
          overflow: "hidden",
          right: side.right === 0 ? 0 : -(side.right + width),
        },
      ]}
    >
      {children}
    </View>
  );
}

/**
 * H55: a scroll view clips what it draws, so on a page padded for the side column it takes the
 * column too and its content keeps the padding: a hero drawn in it then reaches the display's edge.
 */
export function useScrollBleed(edge: "both" | "right" = "both") {
  const side = useSideInsets();
  const left = edge === "right" ? 0 : side.left;
  return {
    /** For a content container that is itself the reading column: it keeps its width and place. */
    column: (column: ReadableContentStyle) => ({
      ...column,
      maxWidth: column.maxWidth + left + side.right,
      paddingLeft: column.paddingHorizontal + left,
      paddingRight: column.paddingHorizontal + side.right,
    }),
    content: { paddingLeft: left, paddingRight: side.right },
    scroll: { marginLeft: -left, marginRight: -side.right },
  };
}
