import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

type Rgb = readonly number[];
type Tokens = ReadonlyMap<string, string>;

const read = (file: string) => readFileSync(resolve(process.cwd(), "src/styles", file), "utf8");
const theme = read("theme.css");
const journey = read("journey.css");

const declarations = (css: string, block: RegExp): [string, string][] =>
  [...(css.match(block)?.[1] ?? "").matchAll(/(?<![\w-])(--[\w-]+):\s*([^\s:;][^:;]*);/g)].map(
    (m) => [m[1], m[2]],
  );

const stage = declarations(journey, /\n\.journey \{([\s\S]*?)\n\}/);
const light = [...declarations(theme, /:root,\s*\.light,\s*\.dark\s*\{([\s\S]*?)\n\}/), ...stage];
const dark = [
  ...light,
  ...declarations(theme, /\.dark\s*\{([\s\S]*?)\n\}/),
  ...declarations(journey, /\n\.dark \.journey \{([\s\S]*?)\n\}/),
];
const hues = [
  ...new Set([...journey.matchAll(/--journey-hue: var\((--schedule-\w+)\)/g)].map((m) => m[1])),
];

function color(value: string, tokens: Tokens): Rgb {
  if (/^#[\da-f]{6}$/i.test(value))
    return [1, 3, 5].map((offset) => Number.parseInt(value.slice(offset, offset + 2), 16) / 255);
  const reference = value.match(/^var\((--[\w-]+)\)$/)?.[1];
  if (reference) return color(tokens.get(reference) ?? `missing ${reference}`, tokens);
  const mix = value
    .replace(/var\((--[\w-]+)\)(?=, )/g, (all, name) =>
      tokens.get(name)?.endsWith("%") ? (tokens.get(name) ?? all) : all,
    )
    .match(/^color-mix\(in srgb, (.+) ([\d.]+)%, (.+)\)$/);
  if (!mix) throw new Error(`Unsupported color: ${value}`);
  const [top, bottom, share] = [color(mix[1], tokens), color(mix[3], tokens), Number(mix[2]) / 100];
  return top.map((channel, index) => channel * share + bottom[index] * (1 - share));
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

describe("onboarding tint contrast", () => {
  it("gives every schedule category a step", () => {
    expect(hues).toHaveLength(7);
  });

  it.each(
    hues.flatMap((hue) => [
      ["light", hue, light],
      ["dark", hue, dark],
    ]) as [string, string, [string, string][]][],
  )("%s %s carries text, errors, outlines and its own hue at WCAG AA", (_theme, hue, base) => {
    const tokens = new Map([...base, ["--journey-hue", `var(${hue})`]]);
    const of = (name: string) => color(`var(${name})`, tokens);
    for (const surface of [of("--journey-canvas"), of("--journey-symbol")]) {
      for (const text of ["--foreground", "--muted-foreground", "--journey-error"])
        expect(contrast(of(text), surface), text).toBeGreaterThanOrEqual(4.5);
      expect(contrast(of("--input"), surface)).toBeGreaterThanOrEqual(3);
    }
    for (const surface of [of("--journey-canvas"), of("--card")])
      expect(contrast(of("--journey-hue"), surface)).toBeGreaterThanOrEqual(3);
  });
});
