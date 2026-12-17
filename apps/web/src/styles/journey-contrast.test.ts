import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

type Rgb = readonly number[];

const read = (file: string) => readFileSync(resolve(process.cwd(), "src/styles", file), "utf8");
const theme = read("theme.css");
const journey = read("journey.css");

const root = theme.match(/:root\s*\{([\s\S]*?)\n\}/)?.[1] ?? "";
const dark = theme.match(/\.dark\s*\{([\s\S]*?)\n\}/)?.[1] ?? "";
const tokens = new Map(
  [...root.matchAll(/(--[\w-]+):\s*([^;]+);/g)].map((match) => [match[1], match[2]]),
);

const over = (top: Rgb, bottom: Rgb, alpha: number): Rgb =>
  top.map((channel, index) => channel * alpha + bottom[index] * (1 - alpha));

function color(value: string): Rgb {
  if (value === "black") return [0, 0, 0];
  if (/^#[\da-f]{6}$/i.test(value))
    return [1, 3, 5].map((offset) => Number.parseInt(value.slice(offset, offset + 2), 16) / 255);
  const reference = value.match(/^var\((--[\w-]+)\)$/)?.[1];
  if (reference) return color(tokens.get(reference) ?? `missing ${reference}`);
  const mix = value.match(/^color-mix\(in srgb, (.+) ([\d.]+)%, (.+)\)$/);
  if (mix) return over(color(mix[1]), color(mix[3]), Number(mix[2]) / 100);
  throw new Error(`Unsupported color: ${value}`);
}

/** The opacity of a `color-mix(… N%, transparent)` token. */
function alpha(name: string): number {
  const match = tokens.get(name)?.match(/ ([\d.]+)%, transparent\)$/);
  if (!match) throw new Error(`${name} is not translucent`);
  return Number(match[1]) / 100;
}

function contrast(one: Rgb, other: Rgb) {
  const luminance = (rgb: Rgb) =>
    rgb.reduce(
      (sum, channel, index) =>
        sum +
        [0.2126, 0.7152, 0.0722][index] *
          (channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4),
      0,
    );
  const [lighter, darker] = [luminance(one), luminance(other)].sort((a, b) => b - a);
  return (lighter + 0.05) / (darker + 0.05);
}

const stops = [
  ...new Set(
    [...journey.matchAll(/--journey-(?:from|to): var\((--journey-\w+)\)/g)].map((m) => m[1]),
  ),
];

describe("onboarding wash contrast", () => {
  it("uses every category hue, the same in both themes", () => {
    expect(stops).toHaveLength(7);
    expect(dark).not.toMatch(/--(category|journey)-/);
  });

  it.each(stops)("%s carries text, errors and field outlines at WCAG AA", (stop) => {
    const ink = color("var(--journey-ink)");
    const wash = color(`var(${stop})`);
    const symbol = over(ink, wash, alpha("--journey-symbol"));
    const card = over(ink, symbol, alpha("--journey-card"));
    const well = over(wash, [0, 0, 0], 0.62);
    expect(contrast(color("var(--journey-error-on-well)"), well)).toBeGreaterThanOrEqual(4.5);
    expect(contrast(ink, well)).toBeGreaterThanOrEqual(4.5);
    for (const surface of [wash, symbol, card]) {
      const secondary = over(ink, surface, alpha("--journey-ink-secondary"));
      expect(contrast(secondary, surface)).toBeGreaterThanOrEqual(4.5);
      expect(contrast(color("var(--journey-error)"), surface)).toBeGreaterThanOrEqual(4.5);
      expect(
        contrast(over(ink, surface, alpha("--journey-outline")), surface),
      ).toBeGreaterThanOrEqual(3);
    }
  });
});
