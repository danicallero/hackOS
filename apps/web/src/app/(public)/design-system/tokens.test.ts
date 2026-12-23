import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import {
  CONTROLS,
  DURATIONS,
  EASINGS,
  INSETS,
  LAYERS,
  POSTERS,
  RADII,
  RHYTHM,
  SHADOWS,
  SIZES,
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
const scale =
  /^--(?:space|page|column|inset|editor|modal|control|target|shell|radius|shadow|z|motion|ease|tv)-/;

const sizes = [
  ...[...RHYTHM, ...INSETS, ...CONTROLS, ...WIDTHS].map((row) => row.token),
  ...[...RADII, ...SHADOWS].map(([token]) => token),
  ...LAYERS.map(([utility]) => `--${utility}`),
  ...DURATIONS,
  ...EASINGS,
  ...VENUE_MOTION,
];

describe("design-system foundations", () => {
  it("lists every scale token the stylesheets define, and no other", () => {
    expect([...sizes].sort()).toEqual(defined.filter((token) => scale.test(token)).sort());
  });

  it("shows every text size, on the token it reads", () => {
    const theme = [
      ...css.matchAll(/^\s*--(text-[a-z0-9]+):\s*(?:var\((--[a-z-]+)\)|[\d.]+rem);/gm),
    ];
    const read = theme.map(([, utility, token]) => [utility, token]);
    expect(read).toEqual([...SIZES, ...POSTERS.map((utility) => [utility, undefined])]);
  });

  it("shows every type class", () => {
    expect([...TYPES].sort()).toEqual(all(/(?:@utility |^\s*\.)(type-[a-z-]+)\b/gm).sort());
  });
});
