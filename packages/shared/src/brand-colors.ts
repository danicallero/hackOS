import { z } from "zod";

/**
 * #2138: the colors an edition can change in its campaign pieces, named for what they do in the
 * layouts. The value is the one of HackUDC 2027, which an edition keeps until it chooses another.
 */
export const BRAND_COLOR_DEFAULTS = {
  dark: "#141244",
  light: "#fafbfb",
  sky: "#a8d3f1",
  accent: "#bf2100",
  highlight: "#f7d06a",
} as const;

export type BrandColor = keyof typeof BRAND_COLOR_DEFAULTS;
export const BRAND_COLORS = Object.keys(BRAND_COLOR_DEFAULTS) as BrandColor[];

/** The ones an edition has chosen. */
export type BrandColors = Partial<Record<BrandColor, string>>;

const hexColor = z.string().regex(/^#[0-9a-f]{6}$/);
export const brandColorsSchema = z.partialRecord(z.enum(BRAND_COLORS), hexColor);

/** `null` goes back to the value hackOS has. */
export const brandColorChangesSchema = z.partialRecord(z.enum(BRAND_COLORS), hexColor.nullable());
export type BrandColorChanges = z.infer<typeof brandColorChangesSchema>;

/** The words the templates write in one of these colors over the other. */
const TEXT_PAIRS: readonly (readonly [text: BrandColor, ground: BrandColor])[] = [
  ["dark", "light"],
  ["dark", "sky"],
  ["dark", "highlight"],
  ["light", "accent"],
];

/** WCAG AA for normal text. */
const LEAST_CONTRAST = 4.5;

function luminance(hex: string): number {
  const [red = 0, green = 0, blue = 0] = [1, 3, 5].map((start) => {
    const channel = Number.parseInt(hex.slice(start, start + 2), 16) / 255;
    return channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * red + 0.7152 * green + 0.0722 * blue;
}

function contrast(one: string, other: string): number {
  const [light = 0, dark = 0] = [luminance(one), luminance(other)].sort((a, b) => b - a);
  return (light + 0.05) / (dark + 0.05);
}

/** The pairs that would leave a text hard to read. */
export function unreadableBrandPairs(colors: BrandColors): (readonly [BrandColor, BrandColor])[] {
  const all = { ...BRAND_COLOR_DEFAULTS, ...colors };
  return TEXT_PAIRS.filter(([text, ground]) => contrast(all[text], all[ground]) < LEAST_CONTRAST);
}
