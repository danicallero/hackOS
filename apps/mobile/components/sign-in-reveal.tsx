import { useEffect, useState } from "react";
import { StyleSheet, useWindowDimensions, View } from "react-native";
import Animated, {
  Easing,
  interpolate,
  runOnJS,
  useAnimatedProps,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withDelay,
  withSpring,
  withTiming,
} from "react-native-reanimated";
import Svg, { Defs, LinearGradient, Path, Stop } from "react-native-svg";
import { backdropStops } from "@/components/activity-hero";
import { SymbolView } from "@/components/symbol";
import { haptic } from "@/lib/haptics";
import { endSignInReveal, type RevealOrigin, useSignInReveal } from "@/lib/sign-in-reveal";
import { colors, radius } from "@/theme";

const AnimatedPath = Animated.createAnimatedComponent(Path);

const BADGE = 112;
const MORPH_MS = 420;
/** Long enough to read the check, even when the data is already there. */
const HOLD_MS = 900;
const OPEN_MS = 620;
/** A slow connection shows the screen's own loading state instead of trapping the person here. */
const MAX_WAIT_MS = 6000;

/** The outline of the app mark: a hexagon with its points left and right. */
function hexagon(cx: number, cy: number, width: number) {
  "worklet";
  const half = width / 2;
  const height = (width * 378) / 431.4 / 2;
  const flat = half * 0.485;
  return `M${cx - flat} ${cy - height}L${cx + flat} ${cy - height}L${cx + half} ${cy}L${cx + flat} ${cy + height}L${cx - flat} ${cy + height}L${cx - half} ${cy}Z`;
}

export function SignInReveal() {
  const reveal = useSignInReveal();
  return reveal ? <Cover origin={reveal.origin} ready={reveal.ready} /> : null;
}

function Cover({ origin, ready }: { origin: RevealOrigin; ready: boolean }) {
  const { width, height } = useWindowDimensions();
  const reducedMotion = useReducedMotion();
  const [held, setHeld] = useState(false);
  const [expired, setExpired] = useState(false);
  const appear = useSharedValue(0);
  const morph = useSharedValue(0);
  const mark = useSharedValue(0);
  const open = useSharedValue(0);
  const opening = held && (ready || expired);
  const cx = width / 2;
  const cy = height / 2;
  const cover = Math.hypot(width, height) * 2.2;

  useEffect(() => {
    appear.value = withTiming(1, { duration: 220 });
    morph.value = withSpring(1, { dampingRatio: 0.85, duration: MORPH_MS });
    mark.value = withDelay(MORPH_MS - 120, withSpring(1, { dampingRatio: 0.7, duration: 420 }));
    const check = setTimeout(() => void haptic("success"), MORPH_MS);
    const hold = setTimeout(() => setHeld(true), HOLD_MS);
    const cap = setTimeout(() => setExpired(true), MAX_WAIT_MS);
    return () => {
      clearTimeout(check);
      clearTimeout(hold);
      clearTimeout(cap);
    };
  }, [appear, mark, morph]);

  useEffect(() => {
    if (!opening) return;
    open.value = withTiming(
      1,
      { duration: reducedMotion ? 220 : OPEN_MS, easing: Easing.bezier(0.6, 0, 0.3, 1) },
      (finished) => {
        if (finished) runOnJS(endSignInReveal)();
      },
    );
  }, [open, opening, reducedMotion]);

  // The hole grows from nothing inside the badge to past the corners of the display.
  const hole = useAnimatedProps(() => ({
    d: `M0 0H${width}V${height}H0Z${
      reducedMotion || open.value === 0 ? "" : hexagon(cx, cy, open.value * cover)
    }`,
  }));
  const ripple = useAnimatedProps(() => ({
    d: hexagon(cx, cy, BADGE + open.value * cover * 1.15),
    strokeOpacity: reducedMotion ? 0 : interpolate(open.value, [0, 0.15, 0.8], [0, 0.7, 0]),
  }));
  const fade = useAnimatedStyle(() => ({
    opacity: reducedMotion ? appear.value * (1 - open.value) : appear.value,
  }));
  // The button becomes a circle in the middle of the screen, then gives way to the hexagon.
  const pill = useAnimatedStyle(() => ({
    height: interpolate(morph.value, [0, 1], [origin.height, BADGE * 0.8]),
    left: interpolate(morph.value, [0, 1], [origin.x, cx - BADGE * 0.4]),
    opacity: 1 - mark.value,
    top: interpolate(morph.value, [0, 1], [origin.y, cy - BADGE * 0.4]),
    width: interpolate(morph.value, [0, 1], [origin.width, BADGE * 0.8]),
  }));
  const badge = useAnimatedStyle(() => ({
    opacity: mark.value * interpolate(open.value, [0, 0.25], [1, 0], "clamp"),
    transform: [
      { scale: interpolate(mark.value, [0, 1], [0.7, 1]) + Math.min(open.value, 0.25) * 2 },
    ],
  }));
  const [top, middle, bottom] = backdropStops("talk", true, true);

  return (
    <Animated.View
      accessibilityViewIsModal
      pointerEvents={opening ? "none" : "auto"}
      style={[StyleSheet.absoluteFill, fade]}
    >
      <Svg width={width} height={height}>
        <Defs>
          <LinearGradient id="cover" x1="0" y1="0" x2="0" y2="1">
            <Stop offset="0" stopColor={top} />
            <Stop offset="0.55" stopColor={middle} />
            <Stop offset="1" stopColor={bottom} />
          </LinearGradient>
        </Defs>
        <AnimatedPath animatedProps={hole} fill="url(#cover)" fillRule="evenodd" />
        <AnimatedPath
          animatedProps={ripple}
          fill="none"
          stroke={colors.onBackdrop as string}
          strokeWidth={3}
        />
      </Svg>
      <Animated.View
        style={[
          { backgroundColor: colors.onBackdrop, borderRadius: radius.full, position: "absolute" },
          pill,
        ]}
      />
      <Animated.View
        style={[
          {
            alignItems: "center",
            height: BADGE,
            justifyContent: "center",
            left: cx - BADGE / 2,
            position: "absolute",
            top: cy - BADGE / 2,
            width: BADGE,
          },
          badge,
        ]}
      >
        <View style={StyleSheet.absoluteFill}>
          <Svg width={BADGE} height={BADGE}>
            <Path
              d={hexagon(BADGE / 2, BADGE / 2, BADGE)}
              fill={colors.onBackdrop as string}
              stroke={colors.onBackdrop as string}
              strokeLinejoin="round"
              strokeWidth={4}
            />
          </Svg>
        </View>
        <SymbolView
          accessible={false}
          name="checkmark"
          size={44}
          tintColor={colors.onBackdropInverse}
          weight="bold"
        />
      </Animated.View>
    </Animated.View>
  );
}
