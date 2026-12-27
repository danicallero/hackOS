import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { EMILIA_ART } from "@hackos/shared/mascot-art";
import {
  BLINK_CLASS,
  MASCOT_MOTION,
  type MotionPose,
  type PartMotion,
} from "@hackos/shared/mascot-motion";
import { describe, expect, it } from "vitest";

const css = readFileSync(resolve(process.cwd(), "src/styles/drawings.css"), "utf8").replace(
  /\/\*[\s\S]*?\*\//g,
  "",
);
const STILL = { x: 0, y: 0, rotate: 0, skewY: 0, scaleX: 1, scaleY: 1, opacity: 1 };
const numbers = (text: string) => (text.match(/-?[\d.]+/g) ?? []).map(Number);

function poseOf(body: string): MotionPose {
  const pose = { ...STILL };
  for (const [, property, value] of body.matchAll(/([\w-]+):\s*([^;]+);/g)) {
    if (property === "opacity") pose.opacity = Number(value);
    if (property === "rotate") pose.rotate = numbers(value)[0];
    if (property === "translate") [pose.x, pose.y = 0] = numbers(value);
    if (property !== "transform") continue;
    for (const [, name, args] of value.matchAll(/(\w+)\(([^)]*)\)/g)) {
      const [a, b] = numbers(args);
      if (name === "translate") Object.assign(pose, { x: a, y: b });
      else if (name === "translateX") pose.x = a;
      else if (name === "scale") Object.assign(pose, { scaleX: a, scaleY: b ?? a });
      else if (name in pose) Object.assign(pose, { [name]: a });
      else throw new Error(`Unknown transform ${name}`);
    }
  }
  return pose;
}

function keyframes(name: string) {
  const opening = `@keyframes ${name} {`;
  const start = css.indexOf(opening) + opening.length;
  const body = css.slice(start, css.indexOf("\n}", start));
  return [...body.matchAll(/([\d.%,\s]+)\{([^}]*)\}/g)]
    .flatMap(([, stops, pose]) => numbers(stops).map((at) => [at, poseOf(pose)] as const))
    .sort(([a], [b]) => a - b);
}

/** What the cascade leaves on an element with these classes. */
function declared(classes: string[]) {
  const found: Record<string, string> = {};
  for (const [, selectors, body] of css.matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
    if (!selectors.split(",").some((one) => classes.some((name) => one.trim() === `.${name}`)))
      continue;
    for (const [, property, value] of body.matchAll(/([\w-]+):\s*([^;]+);/g)) {
      if (property === "animation") {
        delete found["animation-name"];
        delete found["animation-delay"];
      }
      found[property] = value.replace(/\s+/g, " ");
    }
  }
  return found;
}

const parts = [
  ...new Set(
    [...JSON.stringify(EMILIA_ART).matchAll(/class=\\"([^\\]+)\\"/g)].map(([, name]) => name),
  ),
].filter((name) => (name.split(" ").at(-1) as string) in MASCOT_MOTION);

describe("the motion of the drawings is the same on the web and in the app (H55)", () => {
  it("moves in the app every part the web moves", () => {
    const web = [...css.matchAll(/^ {2}\.((?:turn|ship|blocks|blower)[\w-]*)[ ,]/gm)].map(
      ([, name]) => name,
    );
    expect(web.filter((name) => !(name in MASCOT_MOTION))).toEqual([]);
    const drawn = parts.map((name) => name.split(" ").at(-1));
    expect(Object.keys(MASCOT_MOTION).filter((name) => !drawn.includes(name))).toEqual([]);
  });

  it("leaves no drawing still", () => {
    const still = Object.entries(EMILIA_ART).flatMap(([kind, drawings]) =>
      drawings.flatMap((markup, variant) =>
        [...markup.matchAll(/class="([^"]+)"/g)].some(
          ([, names]) =>
            (names.split(" ").at(-1) as string) in MASCOT_MOTION && !names.endsWith(BLINK_CLASS),
        )
          ? []
          : [`${kind} ${variant}`],
      ),
    );
    expect(still).toEqual([]);
  });

  it.each(parts.filter((name) => name !== BLINK_CLASS))("%s", (part) => {
    const classes = part.split(" ");
    const motion = MASCOT_MOTION[classes.at(-1) as string] as PartMotion;
    const style = declared(classes);
    const animations = style.animation.split(/,(?![^(]*\))/).map((one) => one.trim());
    expect(motion.tracks).toHaveLength(animations.length);
    animations.forEach((animation, track) => {
      const [name, ...rest] = animation.split(" ");
      expect(
        motion.tracks[track].map(([at, pose]) => [at, { ...STILL, ...pose }]),
        name,
      ).toEqual(keyframes(style["animation-name"] ?? name));
      const [duration, delay = 0] = [...animation.matchAll(/(-?[\d.]+)s\b/g)].map(([, s]) =>
        Math.round(Number(s) * 1000),
      );
      const extra = style["animation-delay"];
      expect(motion.duration).toBe(duration);
      expect(motion.delay ?? 0).toBe(extra ? Math.round(Number.parseFloat(extra) * 1000) : delay);
      const last = rest.at(-1) as string;
      const turns = last === "infinite" ? Number.POSITIVE_INFINITY : /^\d+$/.test(last) ? +last : 1;
      expect(motion.turns).toBe(turns);
    });
    if (style["transform-origin"])
      expect(motion.origin).toEqual(numbers(style["transform-origin"]));
  });
});
