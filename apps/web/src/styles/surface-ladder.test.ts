import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

// H72, H55: the elevation ladder in docs/design-web.md § Elevation ladder. Light layers step darker
// and dark layers step lighter, and text and field outlines stay legible on every rung.
type Rgb = readonly [number, number, number];

const styles = readFileSync(resolve(process.cwd(), "src/styles/theme.css"), "utf8");

function block(selector: string) {
  const match = styles.match(new RegExp(`(?:^|[^,]\\n)${selector}\\s*\\{([\\s\\S]*?)\\n\\}`));
  if (!match) throw new Error(`Missing ${selector} block`);
  return match[1];
}

function tokens(dark: boolean) {
  const declarations = `${block(":root,\\s*\\.light,\\s*\\.dark")}\n${dark ? block("\\.dark") : ""}`;
  return Object.fromEntries(
    [...declarations.matchAll(/(--[\w-]+):\s*([^;]+);/g)].map((m) => [m[1], m[2].trim()]),
  );
}

function blend(overlay: Rgb, background: Rgb, alpha: number): Rgb {
  return [0, 1, 2].map((i) => overlay[i] * alpha + background[i] * (1 - alpha)) as unknown as Rgb;
}

function resolveColor(theme: Record<string, string>, value: string): Rgb {
  if (/^#[\da-f]{6}$/i.test(value)) {
    return [1, 3, 5].map((o) => Number.parseInt(value.slice(o, o + 2), 16) / 255) as unknown as Rgb;
  }
  const reference = value.match(/^var\((--[\w-]+)\)$/);
  if (reference) return resolveColor(theme, theme[reference[1]]);
  const mix = value.match(/^color-mix\(in srgb, (var\(--[\w-]+\)) ([\d.]+)%, (var\(--[\w-]+\))\)$/);
  if (mix) {
    return blend(resolveColor(theme, mix[1]), resolveColor(theme, mix[3]), Number(mix[2]) / 100);
  }
  throw new Error(`Unsupported color: ${value}`);
}

function luminance(color: Rgb) {
  return color.reduce(
    (sum, c, i) =>
      sum + [0.2126, 0.7152, 0.0722][i] * (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4),
    0,
  );
}

function contrast(a: Rgb, b: Rgb) {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
}

const rungs = ["background", "card", "popover", "muted"] as const;
const surfaces = ["--background", "--card", "--popover", "--muted", "--muted", "--accent"];

describe.each([
  ["light", false],
  ["dark", true],
])("%s elevation ladder", (_name, dark) => {
  const theme = tokens(dark);
  const color = (name: string) => resolveColor(theme, theme[name]);

  it("steps each rung away from the canvas in the theme's direction", () => {
    const lum = rungs.map((r) => luminance(color(`--${r}`)));
    for (let i = 1; i < lum.length; i++) {
      // Dark inset sits above the overlay (a fill inside it); light inset is the deepest tint.
      expect(dark ? lum[i] > lum[i - 1] : lum[i] < lum[i - 1], rungs[i]).toBe(true);
    }
  });

  it("keeps body and muted text at AA on every surface", () => {
    for (const surface of surfaces) {
      expect(contrast(color("--foreground"), color(surface)), surface).toBeGreaterThanOrEqual(4.5);
      expect(contrast(color("--muted-foreground"), color(surface)), surface).toBeGreaterThanOrEqual(
        4.5,
      );
    }
  });

  it("keeps field outlines at 3:1 on every surface", () => {
    for (const surface of surfaces) {
      expect(contrast(color("--input"), color(surface)), surface).toBeGreaterThanOrEqual(3);
    }
  });

  it("keeps the warning tone at 3:1 on every surface, and at AA as text on the canvas", () => {
    for (const surface of surfaces) {
      expect(contrast(color("--warning"), color(surface)), surface).toBeGreaterThanOrEqual(3);
    }
    expect(contrast(color("--warning"), color("--background"))).toBeGreaterThanOrEqual(4.5);
  });

  it("keeps every chart colour at 3:1 on every surface, and no two alike", () => {
    const charts = [1, 2, 3, 4, 5].map((step) => `--chart-${step}`);
    for (const chart of charts) {
      for (const surface of surfaces) {
        expect(
          contrast(color(chart), color(surface)),
          `${chart} on ${surface}`,
        ).toBeGreaterThanOrEqual(3);
      }
    }
    expect(new Set(charts.map((chart) => color(chart).join())).size).toBe(charts.length);
  });

  it("separates layers with a hairline and fills from the surface they sit on", () => {
    expect(contrast(color("--border"), color("--card"))).toBeGreaterThanOrEqual(1.2);
    expect(contrast(color("--border"), color("--popover"))).toBeGreaterThanOrEqual(1.2);
    for (const base of ["--card", "--popover"]) {
      expect(contrast(color("--muted"), color(base)), base).toBeGreaterThanOrEqual(1.05);
    }
    expect(contrast(color("--accent"), color("--popover"))).toBeGreaterThanOrEqual(1.1);
    expect(contrast(color("--background"), color("--card"))).toBeGreaterThanOrEqual(1.1);
  });
});
