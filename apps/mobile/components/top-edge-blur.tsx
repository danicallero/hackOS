import { View } from "react-native";
import { SystemBlur } from "@/components/system-blur";
import { colors } from "@/theme/colors";

/**
 * H55: the system blur under a screen's top controls once content scrolls beneath them, with the
 * bar's hairline at its lower edge. A plain view, so unlike a populated native bar it never takes
 * the touches of the floating buttons over it.
 */
export function TopEdgeBlur({ height }: { height: number }) {
  return (
    <View
      pointerEvents="none"
      style={{
        height,
        left: 0,
        overflow: "hidden",
        position: "absolute",
        right: 0,
        top: 0,
        zIndex: 5,
      }}
    >
      <SystemBlur intensity={100} />
      <View
        style={{
          backgroundColor: colors.separator,
          bottom: 0,
          height: 0.5,
          left: 0,
          position: "absolute",
          right: 0,
        }}
      />
    </View>
  );
}
