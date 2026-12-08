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
  withTiming,
} from "react-native-reanimated";
import Svg, { Circle, Defs, LinearGradient, Path, Stop } from "react-native-svg";
import {
  ISO_NODE_RADIUS,
  ISO_TRACK_WIDTH,
  ISO_TRACKS,
  ISO_VIEWBOX,
  type IsoTrack,
} from "@/assets/images/iso-strokes";
import { backdropStops } from "@/components/activity-hero";
import { haptic } from "@/lib/haptics";
import { endSignInReveal, type RevealOrigin, useSignInReveal } from "@/lib/sign-in-reveal";
import { colors, radius } from "@/theme";

const AnimatedPath = Animated.createAnimatedComponent(Path);
const AnimatedCircle = Animated.createAnimatedComponent(Circle);

/** The mark is rasterised at its resting size: every drawn frame repaints it on the UI thread. */
const MARK = 190;
const MARK_HEIGHT = (MARK * ISO_VIEWBOX.height) / ISO_VIEWBOX.width;
const MORPH_MS = 320;
const DRAW_MS = Math.max(...ISO_TRACKS.map((track) => track.delay + track.duration));
/**
 * Mounting the app blocks the UI thread, so the drawing waits for the first screen, this long at
 * most.
 */
const SETTLE_MS = 900;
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
  const [morphed, setMorphed] = useState(false);
  const [settled, setSettled] = useState(false);
  const [expired, setExpired] = useState(false);
  const appear = useSharedValue(0);
  const morph = useSharedValue(0);
  const trace = useSharedValue(0);
  const open = useSharedValue(0);
  const opening = held && (ready || expired);
  const cx = width / 2;
  const cy = height / 2;
  // Wide enough for the hexagon's slanted sides to clear the corners.
  const cover = Math.hypot(width, height) * 1.8;

  const drawing = morphed && (ready || settled);

  useEffect(() => {
    appear.value = withTiming(1, { duration: 260 });
    morph.value = withTiming(1, { duration: MORPH_MS, easing: Easing.inOut(Easing.cubic) });
    const gathered = setTimeout(() => setMorphed(true), MORPH_MS - 100);
    const settle = setTimeout(() => setSettled(true), SETTLE_MS);
    const cap = setTimeout(() => setExpired(true), MAX_WAIT_MS);
    return () => {
      clearTimeout(gathered);
      clearTimeout(settle);
      clearTimeout(cap);
    };
  }, [appear, morph]);

  useEffect(() => {
    if (!drawing) return;
    trace.value = withTiming(1, { duration: DRAW_MS, easing: Easing.linear });
    const check = setTimeout(() => void haptic("success"), DRAW_MS);
    // Long enough to see the mark complete.
    const hold = setTimeout(() => setHeld(true), DRAW_MS + 200);
    return () => {
      clearTimeout(check);
      clearTimeout(hold);
    };
  }, [drawing, trace]);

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
        : // Read from `open` alone, so the full-screen layer is not repainted while drawing.
          hexagon(
            cx,
            cy,
            (MARK + open.value * (cover - MARK)) *
              interpolate(open.value, [0, 0.35], [0, 1], "clamp"),
          )
    }`,
  }));
  const mark = useAnimatedStyle(() => ({
    opacity: interpolate(open.value, [0, 0.55], [1, 0], "clamp"),
    transform: [{ scale: size.value / MARK }],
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
            left: cx - MARK / 2,
            position: "absolute",
            top: cy - MARK_HEIGHT / 2,
            width: MARK,
          },
          mark,
        ]}
      >
        <Svg
          width={MARK}
          height={MARK_HEIGHT}
          viewBox={`0 0 ${ISO_VIEWBOX.width} ${ISO_VIEWBOX.height}`}
          style={{ overflow: "visible" }}
        >
          {ISO_TRACKS.map((track) => (
            <Track key={track.d} track={track} clock={trace} />
          ))}
        </Svg>
      </Animated.View>
    </Animated.View>
  );
}

/** One track of the circuit: its line runs out, and a node pops where it arrives. */
function Track({ track, clock }: { track: IsoTrack; clock: SharedValue<number> }) {
  const { d, length, delay, duration, startNode, endNode } = track;
  const progress = useDerivedValue(() => {
    const t = Math.min(1, Math.max(0, (clock.value * DRAW_MS - delay) / duration));
    return t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2;
  });
  const line = useAnimatedProps(() => ({
    strokeDashoffset: length * (1 - progress.value),
    strokeOpacity: progress.value > 0 ? 1 : 0,
  }));
  const start = useAnimatedProps(() => ({
    r: ISO_NODE_RADIUS * Math.min(1, progress.value * 8),
  }));
  const end = useAnimatedProps(() => ({
    r: ISO_NODE_RADIUS * Math.max(0, (progress.value - 0.85) / 0.15),
  }));
  const white = colors.onBackdrop as string;
  return (
    <>
      <AnimatedPath
        animatedProps={line}
        d={d}
        fill="none"
        stroke={white}
        strokeDasharray={[length, length]}
        strokeLinecap="round"
        strokeLinejoin="round"
        strokeWidth={ISO_TRACK_WIDTH}
      />
      {startNode ? (
        <AnimatedCircle animatedProps={start} cx={startNode.x} cy={startNode.y} fill={white} />
      ) : null}
      {endNode ? (
        <AnimatedCircle animatedProps={end} cx={endNode.x} cy={endNode.y} fill={white} />
      ) : null}
    </>
  );
}
