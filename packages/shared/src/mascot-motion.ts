/**
 * How the parts of the mascot drawings move, by the class that marks each in `mascot-art` (H55).
 * The app plays these; the web plays the keyframes of its `styles/drawings.css`, and
 * `mascot-motion.test.ts` there fails when the two differ.
 */
export type MotionPose = {
  x?: number;
  y?: number;
  rotate?: number;
  skewY?: number;
  scaleX?: number;
  scaleY?: number;
  opacity?: number;
};

/** Percentage of one turn, and the pose at it. Each stretch eases on its own, as in CSS. */
export type MotionFrame = readonly [at: number, pose: MotionPose];

export type PartMotion = {
  duration: number;
  /** `Infinity` for as long as the drawing shows. */
  turns: number;
  delay?: number;
  /** Stillness before each turn of an endless motion. */
  rest?: number;
  origin?: readonly [number, number];
  easing: readonly [number, number, number, number];
  /** Tracks add up, for parts that travel and tilt at different moments. */
  tracks: readonly (readonly MotionFrame[])[];
};

const EASE_IN_OUT = [0.42, 0, 0.58, 1] as const;
const EASE_MOVE = [0.2, 0, 0, 1] as const;
const SHOULDER = [59, 58] as const;
const FACE = [55, 11] as const;

const gesture = (
  frames: readonly MotionFrame[],
  origin: readonly [number, number] = SHOULDER,
  more: Partial<PartMotion> = {},
): PartMotion => ({
  duration: 3200,
  turns: 1,
  origin,
  easing: EASE_IN_OUT,
  tracks: [frames],
  ...more,
});
const blower = (rest: MotionPose, out: MotionPose): PartMotion =>
  gesture(
    [
      [0, rest],
      [8, rest],
      [32, out],
      [60, out],
      [82, rest],
      [100, rest],
    ],
    [0, 0],
    { duration: 1800, turns: 2, easing: EASE_MOVE },
  );
const hop = (delay: number): PartMotion =>
  gesture(
    [
      [0, {}],
      [10, { scaleX: 1.06, scaleY: 0.9 }],
      [34, { y: -11, scaleX: 0.97, scaleY: 1.04 }],
      [55, {}],
      [62, { scaleX: 1.06, scaleY: 0.9 }],
      [72, {}],
      [100, {}],
    ],
    [0, 0],
    { duration: 900, turns: 3, delay },
  );
const wave = (delay: number): PartMotion =>
  gesture(
    [
      [0, {}],
      [25, { x: 7, y: 1 }],
      [50, { x: -7, y: -1 }],
      [75, { x: 7, y: 1 }],
      [100, {}],
    ],
    [0, 0],
    { duration: 4000, delay },
  );
const flag = (x: number, delay: number): PartMotion =>
  gesture(
    [
      [0, {}],
      [25, { skewY: -9, scaleX: 0.96 }],
      [75, { skewY: 7 }],
      [100, {}],
    ],
    [x, 0],
    { duration: 800, turns: 5, delay },
  );
const pop = (delay: number): PartMotion =>
  gesture(
    [
      [0, {}],
      [20, {}],
      [34, { scaleX: 1.35, scaleY: 1.35 }],
      [46, { scaleX: 0.9, scaleY: 0.9 }],
      [58, {}],
      [100, {}],
    ],
    [0, 0],
    { delay },
  );
const bar = (start: number, peak: number, end: number): PartMotion =>
  gesture(
    [
      ...(start ? [[0, { scaleY: 0 }] as const] : []),
      [start, { scaleY: 0 }],
      [peak, { scaleY: 1.12 }],
      [end, {}],
      [100, {}],
    ],
    [120, 26],
  );

/** Only in the app: on the web the wobbling line already keeps her alive. */
export const BLINK_CLASS = "open-eyes";

export const MASCOT_MOTION: Readonly<Record<string, PartMotion>> = {
  [BLINK_CLASS]: gesture(
    [
      [0, {}],
      [50, { scaleY: 0.1 }],
      [100, {}],
    ],
    FACE,
    { duration: 220, turns: Number.POSITIVE_INFINITY, rest: 3600 },
  ),
  "turn-key": gesture(
    [
      [0, {}],
      [15, { rotate: -16 }],
      [30, { rotate: 9 }],
      [45, { rotate: -16 }],
      [60, {}],
      [100, {}],
    ],
    [95, 38],
    { duration: 2800, turns: Number.POSITIVE_INFINITY },
  ),
  "turn-hammer": gesture(
    [
      [0, {}],
      [30, { rotate: -3 }],
      [50, { rotate: 12 }],
      [62, {}],
      [100, {}],
    ],
    SHOULDER,
    { duration: 1200, turns: 3 },
  ),
  "blower-paper": blower({ x: 32 }, { x: 0 }),
  "blower-coil": blower({ scaleX: 1.1, scaleY: 1.1 }, { scaleX: 0.8, scaleY: 0.8 }),
  "blower-spiral": blower({ rotate: 400 }, { rotate: 0 }),
  "blower-sound": gesture(
    [
      [0, { opacity: 0 }],
      [28, { opacity: 0 }],
      [36, { opacity: 1 }],
      [56, { opacity: 1 }],
      [64, { opacity: 0 }],
      [100, { opacity: 0 }],
    ],
    [0, 0],
    { duration: 1800, turns: 2, easing: EASE_MOVE },
  ),
  ship: gesture([], [60, 80], {
    duration: 4000,
    tracks: [
      [
        [0, {}],
        [12.5, { y: -5 }],
        [37.5, { y: 4 }],
        [62.5, { y: -5 }],
        [87.5, { y: 4 }],
        [100, {}],
      ],
      [
        [0, {}],
        [25, { rotate: 6 }],
        [50, { rotate: -6 }],
        [75, { rotate: 6 }],
        [100, {}],
      ],
    ],
  }),
  "ship-wave": wave(0),
  "ship-wave-back": wave(-700),
  "ship-flag": flag(99, 0),
  "ship-flag-tail": flag(141, 160),
  "blocks-roof": gesture(
    [
      [0, {}],
      [10, { y: -5 }],
      [30, { x: 14, y: 3, rotate: 10 }],
      [40, { x: 14, y: 20, rotate: 10 }],
      [70, { x: 14, y: 20, rotate: 10 }],
      [82, { x: 14, y: 3, rotate: 10 }],
      [100, {}],
    ],
    [82, 31],
  ),
  "blocks-wing": gesture(
    [
      [0, {}],
      [10, { rotate: -7 }],
      [30, { rotate: 4 }],
      [40, { rotate: 24 }],
      [55, { rotate: 14 }],
      [70, { rotate: 24 }],
      [82, { rotate: 4 }],
      [100, {}],
    ],
    [46, 58],
  ),
  "blocks-tower": gesture(
    [
      [0, {}],
      [39, {}],
      [43, { scaleX: 1.03, scaleY: 0.94 }],
      [48, { scaleX: 0.99, scaleY: 1.03 }],
      [54, {}],
      [100, {}],
    ],
    [103, 84],
  ),
  "turn-snack": gesture([
    [0, {}],
    [20, { rotate: -15 }],
    [30, { rotate: -9 }],
    [40, { rotate: -15 }],
    [50, { rotate: -9 }],
    [60, { rotate: -15 }],
    [100, {}],
  ]),
  "turn-wave": gesture(
    [
      [0, {}],
      [50, { rotate: -14 }],
      [100, {}],
    ],
    SHOULDER,
    { duration: 800, turns: 4 },
  ),
  "turn-hop": hop(0),
  "turn-hop-second": hop(300),
  "turn-hop-third": hop(600),
  "turn-blink": gesture(
    [
      [0, { opacity: 1 }],
      [25, { opacity: 0 }],
      [50, { opacity: 1 }],
      [75, { opacity: 0 }],
      [100, { opacity: 1 }],
    ],
    [0, 0],
    { duration: 1600, turns: 2 },
  ),
  "turn-lids": gesture(
    [
      [0, {}],
      [26, {}],
      [30, { scaleY: 0.1 }],
      [34, {}],
      [74, {}],
      [78, { scaleY: 0.1 }],
      [82, {}],
      [100, {}],
    ],
    FACE,
  ),
  "turn-hush": gesture([
    [0, {}],
    [30, {}],
    [40, { rotate: 7 }],
    [50, { rotate: 1 }],
    [60, { rotate: 7 }],
    [70, {}],
    [100, {}],
  ]),
  "turn-door": gesture(
    [
      [0, { scaleX: 0.05 }],
      [35, { scaleX: 1.08 }],
      [50, {}],
      [100, {}],
    ],
    [112, 40],
  ),
  "turn-walk": gesture(
    [
      [0, { x: 34 }],
      [25, { x: 34 }],
      [35, { x: 28, y: -4, rotate: -3 }],
      [45, { x: 21 }],
      [55, { x: 14, y: -4, rotate: 3 }],
      [65, { x: 8 }],
      [75, { x: 3, y: -4, rotate: -3 }],
      [85, {}],
      [100, {}],
    ],
    [60, 85],
  ),
  "turn-bar": bar(0, 35, 50),
  "turn-bar-second": bar(18, 48, 60),
  "turn-bar-third": bar(36, 66, 78),
  "turn-point": gesture([
    [0, {}],
    [25, { rotate: -6 }],
    [50, { rotate: 3 }],
    [75, { rotate: 10 }],
    [100, {}],
  ]),
  "turn-shades": gesture(
    [
      [0, { y: -20, rotate: -12 }],
      [25, { y: 1.5 }],
      [32, { y: -1.5 }],
      [40, {}],
      [100, {}],
    ],
    FACE,
  ),
  "turn-cheers": gesture([
    [0, {}],
    [45, {}],
    [60, { y: -5, rotate: -7 }],
    [70, { y: -3, rotate: 4 }],
    [80, { y: -5, rotate: -7 }],
    [100, {}],
  ]),
  "turn-pop": pop(0),
  "turn-bob": gesture(
    [
      [0, {}],
      [20, { y: -6 }],
      [40, {}],
      [55, { y: -3 }],
      [70, {}],
      [100, {}],
    ],
    [0, 0],
  ),
  "turn-rattle": gesture(
    [
      [0, {}],
      [20, {}],
      [28, { x: -3 }],
      [36, { x: 3 }],
      [44, { x: -3 }],
      [52, { x: 2 }],
      [60, {}],
      [100, {}],
    ],
    [0, 0],
  ),
  "turn-doze": gesture(
    [
      [0, {}],
      [25, { x: 3, y: -5, opacity: 0.2 }],
      [50, {}],
      [75, { x: 3, y: -5, opacity: 0.2 }],
      [100, {}],
    ],
    [0, 0],
  ),
  "turn-spin": gesture(
    [
      [0, {}],
      [30, { rotate: 50 }],
      [65, { rotate: -25 }],
      [100, {}],
    ],
    [0, 0],
  ),
  "turn-deliver": gesture(
    [
      [0, { x: -14, y: -6 }],
      [15, { x: -14, y: -6 }],
      [45, { x: 3, y: 1 }],
      [60, {}],
      [100, {}],
    ],
    [0, 0],
  ),
  "turn-peek": gesture(
    [
      [0, {}],
      [25, {}],
      [40, { y: 5 }],
      [70, { y: 5 }],
      [85, {}],
      [100, {}],
    ],
    [0, 0],
  ),
  "turn-toss": gesture(
    [
      [0, {}],
      [15, { y: 1 }],
      [40, { y: -7, rotate: -14 }],
      [65, { y: 1 }],
      [75, {}],
      [100, {}],
    ],
    [0, 0],
  ),
  "turn-tear": gesture(
    [
      [0, {}],
      [35, { y: 10, opacity: 0 }],
      [36, { opacity: 0 }],
      [55, {}],
      [100, {}],
    ],
    [0, 0],
  ),
  "turn-rain": gesture(
    [
      [0, {}],
      [45, { x: -3, y: 7, opacity: 0 }],
      [55, { opacity: 0 }],
      [100, {}],
    ],
    [0, 0],
    { duration: 1600, turns: 2 },
  ),
  "turn-pop-second": pop(300),
};
