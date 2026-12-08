import type { ReactNode } from "react";
import { StyleSheet, View } from "react-native";
import { useSideInsets } from "@/lib/vertical-bar-edge";

/** The reported side column can be narrower than the strip the system leaves bare (a fold in landscape), so the wash overshoots and the window clips it. */
const OVERSCAN = 160;

/**
 * H4: a full-screen backdrop that runs under the system's side column (a folded Duo's hinge bar)
 * while the content stays clear of it. Every backdrop surface goes through here, so none shows a
 * bare strip.
 */
export function SideBleed({ children }: { children: ReactNode }) {
  const side = useSideInsets();
  return (
    <View
      pointerEvents="none"
      style={[
        StyleSheet.absoluteFill,
        { left: -(side.left + OVERSCAN), overflow: "hidden", right: -(side.right + OVERSCAN) },
      ]}
    >
      {children}
    </View>
  );
}
