import MaskedView from "@react-native-masked-view/masked-view";
import type { ReactNode } from "react";
import { StyleSheet, useWindowDimensions, View } from "react-native";
import { SystemBlur } from "@/components/system-blur";
import { useColorScheme } from "@/components/useColorScheme";
import { colors } from "@/theme/colors";

const BLUR_MASK =
  "linear-gradient(to bottom, rgba(0,0,0,1) 0%, rgba(0,0,0,0.85) 50%, rgba(0,0,0,0) 100%)";
/** Solid behind the whole bar: with no blur, anything half shown reads through the title. */
const OPAQUE_BAR_MASK = "linear-gradient(to bottom, rgba(0,0,0,1) 80%, rgba(0,0,0,0) 100%)";

const ANDROID_FADE = {
  light: "linear-gradient(to bottom, rgba(242,242,247,0.97) 65%, rgba(242,242,247,0) 100%)",
  dark: "linear-gradient(to bottom, rgba(0,0,0,0.97) 65%, rgba(0,0,0,0) 100%)",
};

/**
 * H55: a soft scroll edge under a screen's floating top controls, like UIKit's: a light blur that
 * fades out downwards, with no material rectangle or hairline. A plain view, so unlike a populated
 * native bar it never takes the touches of the buttons over it.
 */
export function TopEdgeBlur({
  height,
  backdrop,
  dark: forceDark,
}: {
  height: number;
  /** The page's own full-screen wash, which Android draws as the band so no rectangle shows. */
  backdrop?: ReactNode;
  /** For a surface painted dark in either appearance. */
  dark?: boolean;
}) {
  const systemDark = useColorScheme() === "dark";
  const dark = forceDark || systemDark;
  const window = useWindowDimensions();
  const android = process.env.EXPO_OS === "android";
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
        // H55: expo-blur only tints on Android, so a near-solid fade keeps scrolled text from
        // reading through the band without drawing a hard edge.
        experimental_backgroundImage:
          android && !backdrop ? ANDROID_FADE[dark ? "dark" : "light"] : undefined,
      }}
    >
      {android && !backdrop ? null : (
        <MaskedView
          style={StyleSheet.absoluteFill}
          maskElement={
            <View
              style={{
                experimental_backgroundImage: android ? OPAQUE_BAR_MASK : BLUR_MASK,
                flex: 1,
              }}
            />
          }
        >
          {android ? (
            <View style={{ backgroundColor: colors.background, height: window.height }}>
              {backdrop}
            </View>
          ) : (
            <SystemBlur dark={forceDark} intensity={18} />
          )}
        </MaskedView>
      )}
    </View>
  );
}
