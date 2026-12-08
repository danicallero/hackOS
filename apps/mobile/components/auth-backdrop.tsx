import { Image } from "expo-image";
import { StatusBar } from "expo-status-bar";
import { useEffect } from "react";
import { useColorScheme, useWindowDimensions } from "react-native";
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
import { ActivityBackdrop } from "@/components/activity-hero";
import { colors } from "@/theme";

const MARK_WIDTH = 376;
const MARK_OVERHANG = 100;
/** One way of the mark's idle drift: slow enough not to pull the eye from the form. */
const DRIFT_MS = 6000;

/** The wash, with the app's mark large and faint in a top corner it travels between. */
export function AuthBackdrop({ markSide }: { markSide: "left" | "right" }) {
  const { width } = useWindowDimensions();
  const reducedMotion = useReducedMotion();
  const dim = useColorScheme() === "dark";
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
      <ActivityBackdrop type="talk" dark rich={!dim} />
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
