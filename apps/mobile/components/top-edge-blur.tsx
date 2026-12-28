import MaskedView from "@react-native-masked-view/masked-view";
import type { ReactNode } from "react";
import { StyleSheet, useWindowDimensions, View } from "react-native";
import Animated, { type SharedValue, useAnimatedStyle } from "react-native-reanimated";
import { LiveBlur, useGlassBackdrop } from "@/components/glass-backdrop";
import { SystemBlur } from "@/components/system-blur";
import { useColorScheme } from "@/components/useColorScheme";
import { colors } from "@/theme/colors";
import { zIndex } from "@/theme/tokens";

const BLUR_MASK =
  "linear-gradient(to bottom, rgba(0,0,0,1) 0%, rgba(0,0,0,0.85) 50%, rgba(0,0,0,0) 100%)";
const FIRM_MASK =
  "linear-gradient(to bottom, rgba(0,0,0,1) 0%, rgba(0,0,0,1) 62%, rgba(0,0,0,0) 100%)";
export const EDGE_FADE = 24;
const VEIL = 0.7;
const firmMask = (height: number) =>
  `linear-gradient(to bottom, rgba(0,0,0,1) 0px, rgba(0,0,0,1) ${Math.max(0, height - EDGE_FADE)}px, rgba(0,0,0,0) ${height}px)`;
/** With no blur, anything half shown reads through the title. */
const OPAQUE_BAR_MASK = "linear-gradient(to bottom, rgba(0,0,0,1) 80%, rgba(0,0,0,0) 100%)";

const ANDROID_FADE = {
  light: "linear-gradient(to bottom, rgba(242,242,247,1) 65%, rgba(242,242,247,0) 100%)",
  dark: "linear-gradient(to bottom, rgba(0,0,0,1) 65%, rgba(0,0,0,0) 100%)",
};
const androidFirmFade = (rgb: string, height: number) =>
  `linear-gradient(to bottom, rgba(${rgb},1) 0px, rgba(${rgb},1) ${Math.max(0, height - EDGE_FADE)}px, rgba(${rgb},0) ${height}px)`;

/**
 * H55: a plain view, so unlike a populated native bar it never takes touches from the buttons
 * over it. On Android it blurs inside a `GlassBackdrop`; elsewhere it paints a fade.
 */
export function TopEdgeBlur({
  height,
  backdrop,
  below = 0,
  dark: forceDark,
  edge = "top",
  firm = false,
  strong = false,
  painted = false,
  progress,
}: {
  /** Tints with `backdrop` instead of blurring, where the chrome material would lay a pale veil. */
  painted?: boolean;
  firm?: boolean;
  strong?: boolean;
  progress?: SharedValue<number>;
  edge?: "top" | "bottom";
  height: number;
  backdrop?: ReactNode;
  /** Window left under a bottom band, such as the keyboard, so `backdrop` still meets the page. */
  below?: number;
  dark?: boolean;
}) {
  const systemDark = useColorScheme() === "dark";
  const dark = forceDark || systemDark;
  const window = useWindowDimensions();
  const target = useGlassBackdrop();
  const live = painted ? null : target;
  const android = process.env.EXPO_OS === "android" && !live;
  const paint = android || painted;
  // Bottom actions include bare labels up to the top of the band. The page's own wash quiets the
  // text behind them; a stronger blur would lay a dark slab over the wash.
  const veiled = edge === "bottom" && !!backdrop && !paint;
  const page = (
    <View
      testID="edge-backdrop"
      style={{
        backgroundColor: colors.background,
        height: window.height,
        left: 0,
        position: "absolute",
        right: 0,
        ...(edge === "top" ? { top: 0 } : { bottom: -below }),
      }}
    >
      {backdrop}
    </View>
  );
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
          // H55: with nothing to blur on Android, a near-solid fade keeps scrolled text from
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
                  : strong || veiled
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
            page
          ) : (
            <>
              {live ? (
                <LiveBlur dark={dark} progress={progress} target={live} />
              ) : (
                <SystemBlur
                  dark={forceDark}
                  intensity={strong ? 100 : firm ? 60 : 18}
                  progress={progress}
                />
              )}
              {strong && !live ? (
                <SystemBlur dark={forceDark} intensity={100} progress={progress} />
              ) : null}
              {veiled ? (
                <View style={[StyleSheet.absoluteFill, { opacity: VEIL }]}>{page}</View>
              ) : null}
            </>
          )}
        </MaskedView>
      )}
    </Animated.View>
  );
}
