const NEUTRAL: RGB = [142, 142, 147];

/** The hero of a person without a photo (system blue). */
export const NO_PHOTO_TINT: RGB = [0, 122, 255];

export type RGB = [number, number, number];

function parseHex(hex: string | null | undefined): RGB | null {
  const match = /^#([0-9a-f]{6})$/i.exec(hex ?? "");
  if (!match) return null;
  const n = Number.parseInt(match[1], 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

function luminance([r, g, b]: RGB): number {
  const lin = (v: number) => {
    const c = v / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b);
}

/**
 * Hero tint from a logo's or photo's dominant color (`color`, "#rrggbb"; null
 * falls back to a neutral gray): a gradient fading to transparent over the screen background,
 * plus the foreground (white or black) that reads on the tint at the strongest
 * point of the gradient. Dark mode darkens the tint so it does not glare.
 */
export function heroTint(
  color: string | null | undefined,
  dark: boolean,
  fallback: RGB = NEUTRAL,
): { gradient: string; foreground: "white" | "black" } {
  const base = parseHex(color) ?? fallback;
  const tint = (dark ? base.map((v) => Math.round(v * 0.6)) : base) as RGB;
  const alpha = dark ? 0.85 : 0.8;
  const ground = dark ? 0 : 255;
  // The name sits about halfway down, where the gradient has already faded to
  // roughly half strength: judge contrast there, not at the top edge.
  const strength = alpha * 0.5;
  const shown = tint.map((v) => Math.round(v * strength + ground * (1 - strength))) as RGB;
  // Contrast against white vs black text: pick the better one.
  const foreground = luminance(shown) > 0.179 ? "black" : "white";
  const [r, g, b] = tint;
  return {
    // Heroes are 620pt tall, starting 300pt above the content to cover the
    // pull-down bounce: hold full strength over that part so the tint is
    // strongest at the top edge of the screen, then fade (H44).
    gradient: `linear-gradient(to bottom, rgba(${r},${g},${b},${alpha}) 0%, rgba(${r},${g},${b},${alpha}) 45%, rgba(${r},${g},${b},0) 100%)`,
    foreground,
  };
}

/**
 * The veil over an ambient (blurred photo) hero (H44): the page's light or
 * dark ground at partial strength, so the photo's colors show while the
 * page's own label colors stay readable on it.
 */
export function ambientVeil(dark: boolean): string {
  // H44, H48: the native material already adds a wash; avoid bleaching the image twice.
  return dark ? "rgba(0,0,0,0.45)" : "rgba(255,255,255,0.2)";
}

/** H44, H48: a faint wash of the picture's color down the whole page, light enough to read on. */
export function pageTint(
  color: string | null,
  dark: boolean,
  fallback: RGB = NEUTRAL,
  strong = false,
): string {
  const base = parseHex(color) ?? fallback;
  // #935: a person's page carries its photo's colour further, its hue lifted out of the grey a
  // face's dominant colour often is, so the page reads as theirs.
  const [r, g, b] = strong ? saturate(base, 2.2) : base;
  const [top, bottom] = strong
    ? dark
      ? [0.42, 0.18]
      : [0.36, 0.14]
    : dark
      ? [0.2, 0.1]
      : [0.14, 0.07];
  return `linear-gradient(to bottom, rgba(${r},${g},${b},${top}) 0%, rgba(${r},${g},${b},${bottom}) 100%)`;
}

function saturate([r, g, b]: RGB, factor: number): RGB {
  const grey = (r + g + b) / 3;
  const lift = (channel: number) =>
    Math.round(Math.min(255, Math.max(0, grey + (channel - grey) * factor)));
  return [lift(r), lift(g), lift(b)];
}
