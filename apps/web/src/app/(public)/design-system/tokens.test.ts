import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import {
  COLOR_GROUPS,
  CONTROLS,
  DURATIONS,
  EASINGS,
  LAYERS,
  RADII,
  RHYTHM,
  SHADOWS,
  TYPES,
  VENUE_MOTION,
  WIDTHS,
} from "./foundation-pages";

const css = [
  "styles/theme.css",
  "styles/buttons.css",
  "styles/surfaces.css",
  "styles/journey.css",
  "app/globals.css",
]
  .map((file) => readFileSync(resolve(process.cwd(), "src", file), "utf8"))
  .join("\n");

const all = (pattern: RegExp) => [...new Set([...css.matchAll(pattern)].map((match) => match[1]))];

const defined = all(/^\s*(--[a-z0-9-]+):/gm);
const scale = /^--(?:space|page|editor|modal|control|target|shell|radius|shadow|z|motion|ease|tv)-/;

const sizes = [
  ...[...RHYTHM, ...CONTROLS, ...WIDTHS].map((row) => row.token),
  ...[...RADII, ...SHADOWS].map(([token]) => token),
  ...LAYERS.map(([utility]) => `--${utility}`),
  ...DURATIONS,
  ...EASINGS,
  ...VENUE_MOTION,
];
const colours = COLOR_GROUPS.flatMap((group) => group.rows);

describe("design-system foundations", () => {
  it("lists every scale token the stylesheets define, and no other", () => {
    expect([...sizes].sort()).toEqual(defined.filter((token) => scale.test(token)).sort());
  });

  it("shows every theme colour", () => {
    const utilities = new Set(
      colours.flatMap((row) => row.bg.split(" ").map((name) => name.replace(/^text-/, "bg-"))),
    );
    const missing = all(/^\s*--color-([a-z0-9-]+):/gm).filter(
      (name) => !utilities.has(`bg-${name}`),
    );
    expect(missing).toEqual([]);
  });

  it("names only colour tokens that exist", () => {
    expect(colours.map((row) => row.token).filter((token) => !defined.includes(token))).toEqual([]);
  });

  it("shows every type class", () => {
    expect([...TYPES].sort()).toEqual(
      all(/(?:@utility |^\s*\.)(type-[a-z-]+|text-meta)\b/gm).sort(),
    );
  });
});
