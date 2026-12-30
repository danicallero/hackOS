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
  for (const [, property, value] of body.matchAll(/(?<![\w-])([\w-]+):\s*([^\s:;][^:;]*);/g)) {
    if (property === "opacity") pose.opacity = Number(value);
    if (property === "rotate") pose.rotate = numbers(value)[0];
    if (property === "translate") [pose.x, pose.y = 0] = numbers(value);
    if (property !== "transform") continue;
    for (const [, name, args] of value.matchAll(/\b(\w+)\(([^()]*)\)/g)) {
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
  return [...body.matchAll(/(?<![\d.%,\s])([\d.%,\s]+)\{([^{}]*)\}/g)]
    .flatMap(([, stops, pose]) => numbers(stops).map((at) => [at, poseOf(pose)] as const))
    .sort(([a], [b]) => a - b);
}

/** What the cascade leaves on an element with these classes. */
function declared(classes: string[]) {
  const found: Record<string, string> = {};
  for (const [, selectors, body] of css.matchAll(/(?<![^{}])([^{}]+)\{([^{}]*)\}/g)) {
    if (!selectors.split(",").some((one) => classes.some((name) => one.trim() === `.${name}`)))
      continue;
    for (const [, property, value] of body.matchAll(/(?<![\w-])([\w-]+):\s*([^\s:;][^:;]*);/g)) {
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

  it("keeps the twelve grapes of New Year at every moment (#1420)", () => {
    const [drawing = ""] = EMILIA_ART.newYear;
    const drawn = [...drawing.matchAll(/<circle [^>]*r="3\.700" fill="var\(--muted\)"/g)].length;
    const flying = keyframes("turn-grape");
    const inBeak = keyframes("turn-grape-eaten");
    for (const [at, { opacity }] of inBeak) {
      const other = flying.find(([moment]) => moment === at)?.[1].opacity;
      expect(drawn - 2 + Number(opacity) + Number(other), `at ${at}%`).toBe(12);
    }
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

  it("keeps what only appears while moving unseen at rest", () => {
    const markup = Object.values(EMILIA_ART).flat().join("");
    const shown = Object.entries(MASCOT_MOTION)
      .filter(([, motion]) => motion.hidden)
      .filter(([name]) => !markup.includes(`<g class="${name}" opacity="0">`));
    expect(shown).toEqual([]);
  });

  const BODY = "M46 50C49 42";
  const WING = "M59 58c11 0 19-7 26-20";
  const EYES = 'class="open-eyes"';
  const BEAK = "M50.5 13.5";

  /** Each moving group of a drawing, with the markup it carries. */
  function groups(markup: string) {
    const open: { name: string; from: number }[] = [];
    const found: { name: string; inner: string }[] = [];
    for (const tag of markup.matchAll(/<g\b([^>]*?)(\/?)>|<\/g>/g)) {
      if (tag[0] === "</g>") {
        const group = open.pop();
        if (group?.name)
          found.push({ name: group.name, inner: markup.slice(group.from, tag.index) });
      } else if (!tag[2]) {
        const name = /class="([^"]+)"/.exec(tag[1])?.[1].split(" ").at(-1) ?? "";
        open.push({ name: name in MASCOT_MOTION ? name : "", from: tag.index });
      }
    }
    return found;
  }

  const drawings = Object.values(EMILIA_ART).flat();

  it("swings a wing from the shoulder, so it never leaves the body", () => {
    const loose = drawings
      .flatMap(groups)
      .filter(({ inner }) => inner.includes(WING) && !inner.includes(BODY))
      .filter(({ name }) => {
        const { origin, tracks } = MASCOT_MOTION[name];
        const moves = tracks.flat().flatMap(([, pose]) => Object.keys(pose));
        return origin?.join() !== "59,58" || moves.some((key) => key !== "rotate");
      });
    expect(loose.map(({ name }) => name)).toEqual([]);
  });

  it("turns the beak with the eyes", () => {
    const apart = drawings.flatMap((markup) => {
      const all = groups(markup);
      return all
        .filter(({ name, inner }) => name !== BLINK_CLASS && inner.includes(EYES))
        .filter(({ inner }) => !inner.includes(BODY))
        .filter(({ name }) => !all.some((one) => one.name === name && one.inner.includes(BEAK)))
        .map(({ name }) => name);
    });
    expect(apart).toEqual([]);
  });

  it.each(parts.filter((name) => name !== BLINK_CLASS))("%s", (part) => {
    const classes = part.split(" ");
    const motion = MASCOT_MOTION[classes.at(-1) as string] as PartMotion;
    const style = declared(classes);
    const animations = (style.animation.match(/(?:[^,()]|\([^()]*\))+/g) ?? []).map((one) =>
      one.trim(),
    );
    expect(motion.tracks).toHaveLength(animations.length);
    animations.forEach((animation, track) => {
      const [name, ...rest] = animation.split(" ");
      expect(
        motion.tracks[track].map(([at, pose]) => [at, { ...STILL, ...pose }]),
        name,
      ).toEqual(keyframes(style["animation-name"] ?? name));
      const [duration, delay = 0] = [...animation.matchAll(/(?<![\d.])(-?[\d.]+)s\b/g)].map(
        ([, s]) => Math.round(Number(s) * 1000),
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
