import { loop, motionCurve } from "@/lib/motion";

/** H41: the mascot's visit to the TV, in seconds from the moment the sofa turns up. */

export const VISIT_EVERY_S = 180;

const SEAT = -0.7;
/** In em per second, so she covers the same ground on any screen and never skates. */
const SPEED = 5.5;
/** One step, from a foot landing to the other one landing. */
const STEP_S = 0.34;
const STRIDE_DEG = 18;
const SITS_S = 20;
/** Where she stands to jump on the sofa, and where she sits, in em. */
const FOOT = 5.4;
const SOFA = 0.9;
const HIPS = [
  [56, 75],
  [69, 75],
] as const;
type Track = [second: number, frame: Keyframe][];

const at = (second: number, frame: Keyframe): [number, Keyframe] => [second, frame];

type Stretch = readonly [from: number, to: number];

/**
 * A walk, step by step: feet land apart with the body low, then the legs cross with the body at its
 * highest, leaning over the foot that carries it.
 */
function walkCycle(stretches: readonly Stretch[]) {
  const rest = { translate: "0 0", rotate: "0deg" };
  const bob: Track = [];
  const legs: [Track, Track] = [[], []];
  for (const [from, to] of stretches) {
    const count = Math.max(1, Math.round((to - from) / STEP_S));
    const step = (to - from) / count;
    bob.push(at(from, rest));
    for (const [index, track] of legs.entries()) {
      const [x, y] = HIPS[index] ?? HIPS[0];
      const swung = (degrees: number) => ({
        transform: `translate(${x}px, ${y}px) rotate(${degrees}deg) translate(${-x}px, ${-y}px)`,
      });
      const side = index ? -1 : 1;
      track.push(at(from, swung(0)));
      for (let landing = 0; landing < count; landing += 1) {
        const forward = (landing % 2 ? -1 : 1) * side;
        track.push(at(from + (landing + 0.5) * step, swung(forward * STRIDE_DEG)));
      }
      track.push(at(to, swung(0)));
    }
    for (let landing = 0; landing < count; landing += 1) {
      const lean = landing % 2 ? "4deg" : "-4deg";
      bob.push(at(from + (landing + 0.5) * step, rest));
      if (landing < count - 1)
        bob.push(at(from + (landing + 1) * step, { translate: "0 -0.3em", rotate: lean }));
    }
    bob.push(at(to, rest));
  }
  return { bob, legs };
}

/** Alternates two frames between `from` and `to`, resting outside them. */
function swing(
  [from, to]: Stretch,
  beat: number,
  one: Keyframe,
  other: Keyframe,
  rest: Keyframe,
): Track {
  const beats = Math.round((to - from) / beat);
  const steps = Array.from({ length: beats }, (_, index) =>
    at(from + (index + 0.5) * ((to - from) / beats), index % 2 ? other : one),
  );
  return [at(from, rest), ...steps, at(to, rest)];
}

/** The theme's venue curves: keyframes built in script cannot read `var()`. */
const curves = () => ({
  sway: motionCurve("--tv-ease-in-out"),
  settle: motionCurve("--tv-ease-out"),
});

function hops({ sway, settle }: ReturnType<typeof curves>) {
  const up = (second: number, height: number): [number, Keyframe] =>
    at(second, { translate: `0 ${height}em`, scale: "0.95 1.06", easing: sway });
  const land = (second: number, height = 0): [number, Keyframe] =>
    at(second, { translate: `0 ${height}em`, scale: "1.08 0.92", easing: settle });
  const stand = (second: number, height = 0): [number, Keyframe] =>
    at(second, { translate: `0 ${height}em`, scale: "1 1", easing: settle });
  const hop = (from: number, height: number, ground = 0) => [
    land(from, ground),
    up(from + 0.35, ground - height),
    land(from + 0.7, ground),
    stand(from + 0.9, ground),
  ];
  return { up, land, stand, hop };
}

/** The whole visit on a stage `far` em wide. */
function choreography(far: number) {
  const theme = curves();
  const { up, land, stand, hop } = hops(theme);
  const half = FOOT + (far - FOOT) / 2;
  const enter = 0.6;
  const pause = enter + (far - half) / SPEED;
  const resume = pause + 2;
  const foot = resume + (half - FOOT) / SPEED;
  const sat = foot + 1.5;
  const rise = sat + SITS_S;
  /** The sofa goes past the point of no return. */
  const over = rise + 2.2;
  const gone = over + 1.3;

  const walks = [
    [enter, pause],
    [resume, foot],
  ] as const;
  const x = (second: number, em: number) => at(second, { left: `${em}em` });
  const left: Track = [
    x(0, far),
    x(enter, far),
    x(pause, half),
    x(resume, half),
    x(foot, FOOT),
    x(foot + 0.4, FOOT),
    x(sat, SOFA),
  ];

  const jump: Track = [
    stand(0),
    ...hop(pause, 1.2),
    ...hop(pause + 1, 0.6),
    // Onto the sofa.
    land(foot + 0.4),
    up(foot + 0.9, -2.6),
    land(sat, SEAT),
    up(sat + 0.4, SEAT - 0.8),
    land(sat + 0.8, SEAT),
    stand(sat + 1, SEAT),
    ...hop(sat + 6, 0.5, SEAT),
    ...hop(sat + 13, 0.9, SEAT),
    ...hop(sat + 13.9, 0.6, SEAT),
    // Thrown clear as it goes over.
    stand(over - 0.1, SEAT),
    up(over + 0.45, SEAT - 1.3),
    stand(gone, SEAT),
  ];

  const still = { rotate: "0deg", translate: "0 0" };
  const tilt = (from: number, degrees: number): Track => [
    at(from, still),
    at(from + 0.8, { rotate: `${degrees}deg` }),
    at(from + 2.4, { rotate: `${degrees}deg` }),
    at(from + 3.2, still),
  ];
  const gait = walkCycle(walks);
  const flail = (degrees: number) =>
    swing([rise, gone], 0.18, { rotate: `${-degrees}deg` }, { rotate: `${degrees}deg` }, still);
  const bob: Track = [
    ...gait.bob,
    ...tilt(sat + 2.5, -6),
    ...tilt(sat + 9, 5),
    ...tilt(sat + 15.5, -5),
    ...flail(14),
  ];
  const kick = (side: number) => {
    const [x, y] = HIPS[side] ?? HIPS[0];
    const swung = (degrees: number) => ({
      transform: `translate(${x}px, ${y}px) rotate(${degrees}deg) translate(${-x}px, ${-y}px)`,
    });
    const reach = side ? -40 : 40;
    return swing([rise, gone], 0.22, swung(reach), swung(-reach), swung(0));
  };
  const legs = [0, 1].map((side) => [...(gait.legs[side] ?? []), ...kick(side)]);

  const tipped = (second: number, degrees: number, down = 0, easing = theme.sway) =>
    at(second, { rotate: `${degrees}deg`, translate: `0 ${down}em`, opacity: 1, easing });
  /** Two near misses, a moment hanging on the back feet, and over it goes. */
  const tip: Track = [
    tipped(0, 0),
    tipped(rise, 0, 0, theme.settle),
    tipped(rise + 0.35, 13),
    tipped(rise + 0.75, -4),
    tipped(rise + 1.2, 24, 0, theme.settle),
    tipped(rise + 1.5, 17),
    tipped(rise + 1.85, 30, 0, theme.settle),
    tipped(over, 33, 0, theme.sway),
    tipped(over + 0.45, 95, 0, theme.settle),
    tipped(over + 0.65, 84, 0, theme.sway),
    tipped(gone, 100, 8),
    at(gone + 0.05, { rotate: "100deg", translate: "0 8em", opacity: 0 }),
  ];

  const shown = (second: number, opacity: number, em = 0) =>
    at(second, { opacity, translate: `0 ${em}em` });
  /** Fades in where it stands: growing or sliding into the bar read as a glitch. */
  const sofa: Track = [
    shown(0, 0, 0.5),
    shown(0.8, 1),
    shown(sat, 1),
    shown(sat + 0.15, 1, 0.2),
    shown(sat + 0.4, 1),
  ];

  return { left, jump, bob, legs, sofa, tip };
}

function keyframes(track: Track): Keyframe[] {
  const last = track[track.length - 1];
  const whole = last ? [...track, at(VISIT_EVERY_S, last[1])] : track;
  return whole.map(([second, frame]) => ({ ...frame, offset: second / VISIT_EVERY_S }));
}

/** Plays the visit on `stage`; a negative `delayMs` joins it part way through. */
export function playVisit(stage: HTMLElement, delayMs: number): () => void {
  const em = Number.parseFloat(getComputedStyle(stage).fontSize);
  if (!stage.clientWidth || !em) return () => {};
  const { left, jump, bob, legs, sofa, tip } = choreography(stage.clientWidth / em);
  const animations: Animation[] = [];
  const play = (selector: string, track: Track, origin?: string) => {
    for (const element of stage.querySelectorAll<HTMLElement | SVGElement>(selector)) {
      if (origin) element.style.transformOrigin = origin;
      const animation = loop(element, keyframes(track), {
        periodMs: VISIT_EVERY_S * 1000,
        delayMs,
      });
      if (animation) animations.push(animation);
    }
  };
  play("[data-visit=walk]", left);
  play("[data-visit=jump]", jump);
  play("[data-visit=sofa]", sofa);
  play("[data-visit=tip]", tip);
  play("[data-visit=bob]", bob);
  play("[data-part=leg]:nth-of-type(1)", legs[0] ?? [], "0 0");
  play("[data-part=leg]:nth-of-type(2)", legs[1] ?? [], "0 0");
  return () => {
    for (const animation of animations) animation.cancel();
  };
}
