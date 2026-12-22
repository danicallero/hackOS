import type { ReactNode } from "react";
import { StyleSheet, useWindowDimensions, View } from "react-native";
import { useSideInsets } from "@/lib/vertical-bar-edge";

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
