import MaskedView from "@react-native-masked-view/masked-view";
import type { ReactNode } from "react";
import { StyleSheet, useWindowDimensions, View } from "react-native";
import Animated, { type SharedValue, useAnimatedStyle } from "react-native-reanimated";
import { SystemBlur } from "@/components/system-blur";
import { useColorScheme } from "@/components/useColorScheme";
import { colors } from "@/theme/colors";
import { zIndex } from "@/theme/tokens";

const BLUR_MASK =
  "linear-gradient(to bottom, rgba(0,0,0,1) 0%, rgba(0,0,0,0.85) 50%, rgba(0,0,0,0) 100%)";
/** A title sits over this one: the blur holds to most of the band, so text passing under reads as colour. */
const FIRM_MASK =
  "linear-gradient(to bottom, rgba(0,0,0,1) 0%, rgba(0,0,0,1) 62%, rgba(0,0,0,0) 100%)";
const FIRM_FADE = 24;
/** Fully opaque through the whole bar zone, then easing out over the last 24 pt. */
const firmMask = (height: number) =>
  `linear-gradient(to bottom, rgba(0,0,0,1) 0px, rgba(0,0,0,1) ${Math.max(0, height - FIRM_FADE)}px, rgba(0,0,0,0) ${height}px)`;
/** Solid behind the whole bar: with no blur, anything half shown reads through the title. */
const OPAQUE_BAR_MASK = "linear-gradient(to bottom, rgba(0,0,0,1) 80%, rgba(0,0,0,0) 100%)";

const ANDROID_FADE = {
  light: "linear-gradient(to bottom, rgba(242,242,247,1) 65%, rgba(242,242,247,0) 100%)",
  dark: "linear-gradient(to bottom, rgba(0,0,0,1) 65%, rgba(0,0,0,0) 100%)",
};
/** `strong` on Android: solid through the whole bar zone, as `firmMask`. */
const androidFirmFade = (rgb: string, height: number) =>
  `linear-gradient(to bottom, rgba(${rgb},1) 0px, rgba(${rgb},1) ${Math.max(0, height - FIRM_FADE)}px, rgba(${rgb},0) ${height}px)`;

/**
 * H55: a soft scroll edge under a screen's floating top controls, like UIKit's: a light blur that
 * fades out downwards, with no material rectangle or hairline. A plain view, so unlike a populated
 * native bar it never takes the touches of the buttons over it.
 */
export function TopEdgeBlur({
  height,
  backdrop,
  dark: forceDark,
  edge = "top",
  firm = false,
  strong = false,
  painted = false,
  progress,
}: {
  /**
   * Paint `backdrop` (or the page colour) instead of blurring, on iOS too: the band takes the
   * page's own tint, where the chrome material would lay a pale veil over it.
   */
  painted?: boolean;
  /** For a band a title is drawn on: a stronger blur that stays at full strength under the title. */
  firm?: boolean;
  /** For the scroll-revealed bar title of a detail: opaque through the bar, double layer. Other bands keep `firm`. */
  strong?: boolean;
  /** 0 to 1: the blur's strength follows the page's scroll (iOS; Android draws a plain fade). */
  progress?: SharedValue<number>;
  /** The screen edge the band hugs; a bottom band fades upwards. */
  edge?: "top" | "bottom";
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
  const paint = android || painted;
  // A painted band has no blur strength to scale, so it fades in instead.
  const fade = useAnimatedStyle(() => (paint && progress ? { opacity: progress.value } : {}));
  return (
    <Animated.View
      pointerEvents="none"
      style={[
        {
          height,
          left: 0,
          position: "absolute",
          right: 0,
          ...(edge === "top" ? { top: 0 } : { bottom: 0 }),
          zIndex: zIndex.band,
          // H55: expo-blur only tints on Android, so a near-solid fade keeps scrolled text from
          // reading through the band without drawing a hard edge.
          experimental_backgroundImage:
            android && !backdrop
              ? (strong
                  ? androidFirmFade(dark ? "0,0,0" : "242,242,247", height)
                  : ANDROID_FADE[dark ? "dark" : "light"]
                ).replace("to bottom", edge === "top" ? "to bottom" : "to top")
              : undefined,
        },
        fade,
      ]}
    >
      {android && !backdrop ? null : (
        <MaskedView
          style={StyleSheet.absoluteFill}
          maskElement={
            <View
              style={{
                experimental_backgroundImage: (android
                  ? OPAQUE_BAR_MASK
                  : strong
                    ? firmMask(height)
                    : firm
                      ? FIRM_MASK
                      : BLUR_MASK
                ).replace("to bottom", edge === "top" ? "to bottom" : "to top"),
                flex: 1,
              }}
            />
          }
        >
          {paint ? (
            <View style={{ backgroundColor: colors.background, height: window.height }}>
              {backdrop}
            </View>
          ) : (
            <>
              <SystemBlur
                dark={forceDark}
                intensity={strong ? 100 : firm ? 60 : 18}
                progress={progress}
              />
              {strong ? <SystemBlur dark={forceDark} intensity={100} progress={progress} /> : null}
            </>
          )}
        </MaskedView>
      )}
    </Animated.View>
  );
}
