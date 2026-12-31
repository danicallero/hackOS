import { EMILIA_BOX } from "@hackos/shared/mascot-art";
import {
  BLINK_CLASS,
  MASCOT_MOTION,
  type MotionFrame,
  type MotionPose,
  type PartMotion,
} from "@hackos/shared/mascot-motion";
import type { BrandLibrary } from "../brand/library.js";
import { shade } from "../brand/shades.js";
import { at, type Box, need } from "./poster.js";

/**
 * #1420: the flat Emilias of the empty states, as inline SVG that takes the colors of the piece,
 * with the gesture each one has in the web and the app.
 */

/** The colors of a drawing: its lines, what fills it and what is behind it. */
export interface FlatTone {
  ink: string;
  fill: string;
  ground: string;
}

/** The tiles of the published mosaic. */
export const FLAT_TONES = {
  navy: { ink: shade("paper"), fill: shade("seaFront"), ground: shade("navy") },
  red: { ink: shade("paper"), fill: shade("redFold"), ground: shade("red") },
  yellow: { ink: shade("navy"), fill: shade("paper"), ground: shade("yellow") },
  sky: { ink: shade("navy"), fill: shade("paper"), ground: shade("skyPlain") },
  paper: { ink: shade("navy"), fill: shade("skyPlain"), ground: shade("paper") },
} as const satisfies Record<string, FlatTone>;

export const FLAT_RATIO = EMILIA_BOX.width / EMILIA_BOX.height;
/** Where her soles are, from the top of the box. */
export const FLAT_FEET = 0.915;

const VIEW_BOX = `${EMILIA_BOX.x} ${EMILIA_BOX.y} ${EMILIA_BOX.width} ${EMILIA_BOX.height}`;

const layer = (markup: string, kind: string) =>
  `<svg class="${kind}" viewBox="${VIEW_BOX}" aria-hidden="true">${markup}</svg>`;

/** `sticker` cuts her out with a light edge, to stand on a dark or busy scene. */
export function flatEmilia(
  library: BrandLibrary,
  name: string,
  box: Box,
  { id, tone, sticker = false }: { id: string; tone: FlatTone; sticker?: boolean },
): string {
  const markup = need(library.flat, name, library);
  const colors = `color:${tone.ink};--muted:${tone.fill};--background:${tone.ground}`;
  return `<div id="${id}" class="flat" style="${at(box)};${colors}">${sticker ? layer(markup, "edge") : ""}${layer(markup, "drawing")}</div>`;
}

export const FLAT_CSS = `.flat svg { position: absolute; inset: 0; width: 100%; height: 100%; overflow: visible; fill: none;
        stroke: currentColor; stroke-width: 2.8; stroke-linecap: round; stroke-linejoin: round; }
      .flat .edge * { fill: ${shade("paper")}; stroke: ${shade("paper")}; stroke-width: 11; }`;

const transformOf = ({ x = 0, y = 0, rotate = 0, skewY = 0, scaleX = 1, scaleY = 1 }: MotionPose) =>
  `transform: translate(${x}px, ${y}px) rotate(${rotate}deg) skewY(${skewY}deg) scale(${scaleX}, ${scaleY})`;

const PROPERTIES = {
  move: {
    moves: ({ opacity: _, ...pose }: MotionPose) => Object.keys(pose).length > 0,
    css: transformOf,
  },
  show: {
    moves: ({ opacity }: MotionPose) => opacity !== undefined,
    css: ({ opacity = 1 }: MotionPose) => `opacity: ${opacity}`,
  },
} as const;

/** The transform and the opacity apart: the tracks of a part add up, and an opacity would not. */
function partAnimations(part: string, { tracks }: PartMotion) {
  return tracks.flatMap((frames: readonly MotionFrame[], track) =>
    (["move", "show"] as const)
      .filter((property) => frames.some(([, pose]) => PROPERTIES[property].moves(pose)))
      .map((property) => ({
        name: `${part}-${property}-${track}`,
        composition: property === "move" && track > 0 ? "add" : "replace",
        frames: frames
          .map(([percent, pose]) => `${percent}% { ${PROPERTIES[property].css(pose)}; }`)
          .join(" "),
      })),
  );
}

const partsOf = (markup: string) =>
  [...new Set([...markup.matchAll(/class="([a-z -]+)"/g)].map(([, names]) => names ?? ""))]
    .map((names) => names.split(" ").at(-1) ?? "")
    .filter((part) => part !== BLINK_CLASS && MASCOT_MOTION[part] !== undefined);

/** A gesture that never ends in the app needs an end here, or the still would catch it halfway. */
const LONGEST_LOOP_MS = 5000;
const turnsOf = ({ duration, turns }: PartMotion) =>
  Number.isFinite(turns) ? turns : Math.max(1, Math.floor(LONGEST_LOOP_MS / duration));

export interface FlatEntry {
  id: string;
  name: string;
  /** When its gesture starts, in seconds. */
  start: number;
}

/** When the last gesture has ended and every drawing is as drawn, in seconds. */
export const gesturesEnd = (library: BrandLibrary, entries: readonly FlatEntry[]): number =>
  Math.max(
    0,
    ...entries.flatMap(({ name, start }) =>
      partsOf(need(library.flat, name, library)).map((part) => {
        const motion = MASCOT_MOTION[part] as PartMotion;
        return start + ((motion.delay ?? 0) + motion.duration * turnsOf(motion)) / 1000;
      }),
    ),
  );

export function flatMotionCss(library: BrandLibrary, entries: readonly FlatEntry[]): string {
  const keyframes = new Map<string, string>();
  const rules = entries.flatMap(({ id, name, start }) =>
    partsOf(need(library.flat, name, library)).map((part) => {
      const motion = MASCOT_MOTION[part] as PartMotion;
      const { duration, delay = 0, easing, origin = [0, 0] } = motion;
      const animations = partAnimations(part, motion);
      for (const animation of animations) keyframes.set(animation.name, animation.frames);
      const timing = `${duration}ms cubic-bezier(${easing.join(", ")}) ${Math.round(start * 1000 + delay)}ms ${turnsOf(motion)}`;
      return `#${id} .${part} { transform-origin: ${origin[0]}px ${origin[1]}px; animation: ${animations.map((each) => `${each.name} ${timing}`).join(", ")}; animation-composition: ${animations.map(({ composition }) => composition).join(", ")}; }`;
    }),
  );
  return [
    ...rules,
    ...[...keyframes].map(([name, frames]) => `@keyframes ${name} { ${frames} }`),
  ].join("\n      ");
}
