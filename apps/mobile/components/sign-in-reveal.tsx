import { useEffect, useState } from "react";
import { StyleSheet, useWindowDimensions } from "react-native";
import Animated, {
  Easing,
  interpolate,
  runOnJS,
  type SharedValue,
  useAnimatedProps,
  useAnimatedStyle,
  useDerivedValue,
  useReducedMotion,
  useSharedValue,
  withDelay,
  withTiming,
} from "react-native-reanimated";
import Svg, { Defs, LinearGradient, Path, Stop } from "react-native-svg";
import { ISO_PATHS, ISO_VIEWBOX } from "@/assets/images/iso-paths";
import { backdropStops } from "@/components/activity-hero";
import { haptic } from "@/lib/haptics";
import { endSignInReveal, type RevealOrigin, useSignInReveal } from "@/lib/sign-in-reveal";
import { colors, radius } from "@/theme";

const AnimatedPath = Animated.createAnimatedComponent(Path);

/** The mark's width once drawn, and the size it is rendered at so zooming stays crisp. */
const MARK = 190;
const MARK_RENDER = MARK * 3;
const MARK_HEIGHT = (MARK_RENDER * ISO_VIEWBOX.height) / ISO_VIEWBOX.width;
const MORPH_MS = 320;
const TRACE_MS = 1150;
const FILL_MS = 320;
/** Long enough to see the mark complete, even when the data is already there. */
const HOLD_MS = 1650;
const OPEN_MS = 760;
/** A slow connection shows the screen's own loading state instead of trapping the person here. */
const MAX_WAIT_MS = 6000;

/** The outline of the app mark: a hexagon with its points left and right. */
function hexagon(cx: number, cy: number, width: number) {
  "worklet";
  const half = width / 2;
  const rise = (width * 378) / 431.4 / 2;
  const flat = half * 0.485;
  return `M${cx - flat} ${cy - rise}L${cx + flat} ${cy - rise}L${cx + half} ${cy}L${cx + flat} ${cy + rise}L${cx - flat} ${cy + rise}L${cx - half} ${cy}Z`;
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
  const trace = useSharedValue(0);
  const fill = useSharedValue(0);
  const open = useSharedValue(0);
  const opening = held && (ready || expired);
  const cx = width / 2;
  const cy = height / 2;
  // Wide enough for the hexagon's slanted sides to clear the corners.
  const cover = Math.hypot(width, height) * 1.8;

  useEffect(() => {
    appear.value = withTiming(1, { duration: 260 });
    morph.value = withTiming(1, { duration: MORPH_MS, easing: Easing.inOut(Easing.cubic) });
    trace.value = withDelay(
      MORPH_MS - 100,
      withTiming(1, { duration: TRACE_MS, easing: Easing.inOut(Easing.cubic) }),
    );
    fill.value = withDelay(MORPH_MS + TRACE_MS - 220, withTiming(1, { duration: FILL_MS }));
    const check = setTimeout(() => void haptic("success"), MORPH_MS + TRACE_MS);
    const hold = setTimeout(() => setHeld(true), HOLD_MS);
    const cap = setTimeout(() => setExpired(true), MAX_WAIT_MS);
    return () => {
      clearTimeout(check);
      clearTimeout(hold);
      clearTimeout(cap);
    };
  }, [appear, fill, morph, trace]);

  useEffect(() => {
    if (!opening) return;
    open.value = withTiming(
      1,
      { duration: reducedMotion ? 220 : OPEN_MS, easing: Easing.bezier(0.65, 0, 0.25, 1) },
      (finished) => {
        if (finished) runOnJS(endSignInReveal)();
      },
    );
  }, [open, opening, reducedMotion]);

  // The mark comes closer as it is drawn, then flies past while its hexagon opens as a window.
  const size = useDerivedValue(() =>
    reducedMotion
      ? MARK
      : interpolate(trace.value, [0, 1], [MARK * 0.6, MARK]) + open.value * (cover - MARK),
  );
  const hole = useAnimatedProps(() => ({
    d: `M0 0H${width}V${height}H0Z${
      reducedMotion || open.value === 0
        ? ""
        : hexagon(cx, cy, size.value * interpolate(open.value, [0, 0.35], [0, 1], "clamp"))
    }`,
  }));
  const mark = useAnimatedStyle(() => ({
    opacity: interpolate(open.value, [0, 0.55], [1, 0], "clamp"),
    transform: [{ scale: size.value / MARK_RENDER }],
  }));
  const fade = useAnimatedStyle(() => ({
    opacity: reducedMotion ? appear.value * (1 - open.value) : appear.value,
  }));
  // The button gathers into the middle, where the trace begins.
  const button = useAnimatedStyle(() => ({
    height: interpolate(morph.value, [0, 1], [origin.height, 12]),
    left: interpolate(morph.value, [0, 1], [origin.x, cx - 6]),
    opacity: interpolate(morph.value, [0.6, 1], [1, 0], "clamp"),
    top: interpolate(morph.value, [0, 1], [origin.y, cy - 6]),
    width: interpolate(morph.value, [0, 1], [origin.width, 12]),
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
      </Svg>
      <Animated.View
        style={[
          { backgroundColor: colors.onBackdrop, borderRadius: radius.full, position: "absolute" },
          button,
        ]}
      />
      <Animated.View
        style={[
          {
            height: MARK_HEIGHT,
            left: cx - MARK_RENDER / 2,
            position: "absolute",
            top: cy - MARK_HEIGHT / 2,
            width: MARK_RENDER,
          },
          mark,
        ]}
      >
        <Svg
          width={MARK_RENDER}
          height={MARK_HEIGHT}
          viewBox={`0 0 ${ISO_VIEWBOX.width} ${ISO_VIEWBOX.height}`}
        >
          {ISO_PATHS.map((path) => (
            <Trace key={path.d} {...path} trace={trace} fill={fill} />
          ))}
        </Svg>
      </Animated.View>
    </Animated.View>
  );
}

/** One shape of the mark: its outline runs first, then it fills in. */
function Trace({
  d,
  length,
  trace,
  fill,
}: {
  d: string;
  length: number;
  trace: SharedValue<number>;
  fill: SharedValue<number>;
}) {
  const props = useAnimatedProps(() => ({
    fillOpacity: fill.value,
    strokeDashoffset: length * (1 - trace.value),
    strokeOpacity: trace.value > 0 ? 1 : 0,
  }));
  return (
    <AnimatedPath
      animatedProps={props}
      d={d}
      fill={colors.onBackdrop as string}
      stroke={colors.onBackdrop as string}
      strokeDasharray={[length, length]}
      strokeLinecap="round"
      strokeWidth={2.5}
    />
  );
}
