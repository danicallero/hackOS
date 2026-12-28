/** WCAG contrast for the colour tests. Colours are `[r, g, b]`, 0 to 255. */
export type Rgb = readonly [number, number, number];

export const BLACK: Rgb = [0, 0, 0];
export const WHITE: Rgb = [255, 255, 255];

export function rgb(color: string): Rgb {
  const short = color.match(/^#([\da-f])([\da-f])([\da-f])$/i);
  if (short)
    return rgb(
      `#${short
        .slice(1)
        .map((digit) => digit + digit)
        .join("")}`,
    );
  const hex = color.match(/^#([\da-f]{2})([\da-f]{2})([\da-f]{2})$/i);
  const channels = hex
    ? hex.slice(1).map((pair) => Number.parseInt(pair, 16))
    : (color.match(/\d+(\.\d+)?/g) ?? []).slice(0, 3).map(Number);
  if (channels.length !== 3) throw new Error(`Not a colour: ${color}`);
  return channels as unknown as Rgb;
}

function luminance(color: Rgb) {
  const [r, g, b] = color.map((value) => {
    const c = value / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

export function ratio(a: Rgb, b: Rgb) {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
}

export function over(ground: Rgb, color: Rgb, alpha: number): Rgb {
  return ground.map((value, index) =>
    Math.round(value * (1 - alpha) + color[index] * alpha),
  ) as unknown as Rgb;
}

/** What a see-through or solid colour looks like once painted on `ground`. */
export function painted(color: unknown, ground: Rgb): Rgb {
  const alpha = String(color).match(/^rgba\(.*,\s*([\d.]+)\)$/)?.[1];
  return over(ground, rgb(String(color)), alpha === undefined ? 1 : Number(alpha));
}
