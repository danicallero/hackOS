import MaskedView from "@react-native-masked-view/masked-view";
import { StyleSheet, View } from "react-native";
import { SystemBlur } from "@/components/system-blur";
import { colors } from "@/theme/colors";

/**
 * H55: a soft scroll edge under a screen's floating top controls, like UIKit's: a light blur that
 * fades out downwards, with no material rectangle or hairline. A plain view, so unlike a populated
 * native bar it never takes the touches of the buttons over it.
 */
export function TopEdgeBlur({ height }: { height: number }) {
  return (
    <View
      pointerEvents="none"
      style={{
        height,
        left: 0,
        position: "absolute",
        right: 0,
        top: 0,
        zIndex: 5,
        // H55: expo-blur only tints on Android, so scrolled text would read through the band.
        backgroundColor: process.env.EXPO_OS === "android" ? colors.background : undefined,
      }}
    >
      {process.env.EXPO_OS === "android" ? null : (
        <MaskedView
          style={StyleSheet.absoluteFill}
          maskElement={
            <View
              style={{
                experimental_backgroundImage:
                  "linear-gradient(to bottom, rgba(0,0,0,1) 0%, rgba(0,0,0,0.85) 50%, rgba(0,0,0,0) 100%)",
                flex: 1,
              }}
            />
          }
        >
          <SystemBlur intensity={18} />
        </MaskedView>
      )}
    </View>
  );
}
