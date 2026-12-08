import { Image } from "expo-image";
import { StatusBar } from "expo-status-bar";
import { useEffect } from "react";
import { StyleSheet, useColorScheme, useWindowDimensions, View } from "react-native";
import Animated, {
  Easing,
  interpolate,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withRepeat,
  withSpring,
  withTiming,
} from "react-native-reanimated";
import { backdropStops } from "@/components/activity-hero";
import { colors } from "@/theme";

const MARK_WIDTH = 376;
const MARK_OVERHANG = 100;
/** One way of the mark's idle drift: slow enough not to pull the eye from the form. */
const DRIFT_MS = 6000;

/** Sky blue in light mode, dark enough all the way for the white text on it. */
const SKY = ["rgb(42, 128, 214)", "rgb(37, 108, 196)", "rgb(32, 88, 170)"];

/** The signed-out wash at the top, at 55 % and at the bottom edge. */
export function useAuthStops() {
  const dim = useColorScheme() === "dark";
  return dim ? backdropStops("talk", true) : SKY;
}

/** The wash, with the app's mark large and faint in a top corner it travels between. */
export function AuthBackdrop({ markSide }: { markSide: "left" | "right" }) {
  const { width } = useWindowDimensions();
  const reducedMotion = useReducedMotion();
  const dim = useColorScheme() === "dark";
  const [top, middle, bottom] = useAuthStops();
  const side = useSharedValue(markSide === "right" ? 1 : 0);

  useEffect(() => {
    const target = markSide === "right" ? 1 : 0;
    side.value = reducedMotion ? target : withSpring(target, { dampingRatio: 0.9, duration: 700 });
  }, [markSide, reducedMotion, side]);

  const drift = useSharedValue(0);

  useEffect(() => {
    if (reducedMotion) return;
    drift.value = withRepeat(
      withTiming(1, { duration: DRIFT_MS, easing: Easing.inOut(Easing.sin) }),
      -1,
      true,
    );
  }, [drift, reducedMotion]);

  const mark = useAnimatedStyle(() => ({
    transform: [
      {
        translateX:
          interpolate(side.value, [0, 1], [-MARK_OVERHANG, width - MARK_WIDTH + MARK_OVERHANG]) +
          drift.value * 14,
      },
      { translateY: drift.value * 18 },
      { rotate: `${interpolate(side.value, [0, 1], [14, -14]) + drift.value * 4}deg` },
      { scale: 1 + drift.value * 0.03 },
    ],
  }));

  return (
    <>
      <StatusBar style="light" />
      <View
        pointerEvents="none"
        style={[
          StyleSheet.absoluteFill,
          {
            experimental_backgroundImage: `linear-gradient(to bottom, ${top} 0%, ${middle} 55%, ${bottom} 100%)`,
          },
        ]}
      />
      <Animated.View
        pointerEvents="none"
        style={[{ left: 0, position: "absolute", top: -30 }, mark]}
      >
        <Image
          accessible={false}
          contentFit="contain"
          source={require("@/assets/images/iso.svg")}
          style={{ height: 330, opacity: dim ? 0.06 : 0.09, width: MARK_WIDTH }}
          tintColor={colors.onBackdrop as string}
        />
      </Animated.View>
    </>
  );
}
