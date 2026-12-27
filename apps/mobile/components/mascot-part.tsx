import { MASCOT_MOTION, type PartMotion } from "@hackos/shared/mascot-motion";
import { type ReactNode, useEffect } from "react";
import Animated, {
  Easing,
  useAnimatedProps,
  useSharedValue,
  withDelay,
  withRepeat,
  withTiming,
} from "react-native-reanimated";
import { G } from "react-native-svg";

const AnimatedG = Animated.createAnimatedComponent(G);
const STILL = { x: 0, y: 0, rotate: 0, skewY: 0, scaleX: 1, scaleY: 1, opacity: 1 };
const RADIANS = Math.PI / 180;

/** The motion of a part, by the most specific of its classes. */
export function partMotion(className: unknown): PartMotion | undefined {
  if (typeof className !== "string") return undefined;
  return MASCOT_MOTION[className.split(" ").at(-1) ?? ""];
}

/** A CSS `cubic-bezier` at `t`, found by halving. */
function eased([x1, y1, x2, y2]: PartMotion["easing"], t: number) {
  "worklet";
  const curve = (a: number, b: number, u: number) =>
    3 * a * u * (1 - u) ** 2 + 3 * b * u ** 2 * (1 - u) + u ** 3;
  let low = 0;
  let high = 1;
  for (let step = 0; step < 14; step++) {
    const middle = (low + high) / 2;
    if (curve(x1, x2, middle) < t) low = middle;
    else high = middle;
  }
  return curve(y1, y2, high);
}

function poseAt({ tracks, easing }: PartMotion, percent: number) {
  "worklet";
  const pose = { ...STILL };
  for (const frames of tracks) {
    let next = 1;
    while (next < frames.length - 1 && frames[next][0] < percent) next++;
    const [start, from] = frames[next - 1];
    const [end, to] = frames[next];
    const t = eased(easing, (percent - start) / (end - start));
    for (const key of Object.keys(STILL) as (keyof typeof STILL)[]) {
      const a = from[key];
      const b = to[key];
      if (a === undefined && b === undefined) continue;
      pose[key] = (a ?? STILL[key]) + ((b ?? STILL[key]) - (a ?? STILL[key])) * t;
    }
  }
  return pose;
}

/** Native groups take the matrix, not `transform`: x' = ax + cy + e, y' = bx + dy + f. */
export function partProps(motion: PartMotion, elapsed: number) {
  "worklet";
  const { duration, turns, origin = [0, 0] } = motion;
  const [ox, oy] = origin;
  const moving = elapsed >= 0 && elapsed < duration * turns;
  const pose = moving ? poseAt(motion, ((elapsed % duration) / duration) * 100) : STILL;
  const cos = Math.cos(pose.rotate * RADIANS);
  const sin = Math.sin(pose.rotate * RADIANS);
  const skew = Math.tan(pose.skewY * RADIANS);
  const a = (cos - sin * skew) * pose.scaleX;
  const b = (sin + cos * skew) * pose.scaleX;
  const c = -sin * pose.scaleY;
  const d = cos * pose.scaleY;
  return {
    matrix: [a, b, c, d, ox + pose.x - a * ox - c * oy, oy + pose.y - b * ox - d * oy],
    opacity: motion.hidden && !moving ? 0 : pose.opacity,
  };
}

/** One moving part of a drawing. It plays when the drawing appears and rests as drawn (H38, H55). */
export function MascotPart({
  className,
  children,
  ...props
}: {
  className?: string;
  children?: ReactNode;
}) {
  const motion = partMotion(className) as PartMotion;
  const { duration, turns, rest = 0, delay = 0 } = motion;
  const endless = turns === Number.POSITIVE_INFINITY;
  const clock = useSharedValue(0);
  useEffect(() => {
    const end = endless ? duration : delay + duration * turns;
    const run = withTiming(end, { duration: end, easing: Easing.linear });
    clock.value = 0;
    clock.value = endless ? withRepeat(withDelay(rest, run), -1) : run;
  }, [clock, delay, duration, endless, rest, turns]);
  const animatedProps = useAnimatedProps(() => partProps(motion, clock.value - delay));
  return (
    <AnimatedG {...props} animatedProps={animatedProps as object}>
      {children}
    </AnimatedG>
  );
}
