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

type Shade = readonly [color: BrandColor, value: string, derive?: (color: string) => string];

const channels = (hex: string) =>
  [1, 3, 5].map((start) => Number.parseInt(hex.slice(start, start + 2), 16));

/** `amount` of `other` in `color`, from 0 to 1. */
function mix(color: string, other: string, amount: number): string {
  const added = channels(other);
  const mixed = channels(color).map((value, index) =>
    Math.round(value + ((added[index] ?? 0) - value) * amount),
  );
  return `#${mixed.map((value) => value.toString(16).padStart(2, "0")).join("")}`;
}
const lighter = (amount: number) => (color: string) => mix(color, "#ffffff", amount);
const darker = (amount: number) => (color: string) => mix(color, "#000000", amount);

/**
 * #2138: every color of the layouts that follows one of the edition's. The value is the one of the
 * published 2027 pieces, measured on them, so an edition that changes nothing draws the same as
 * before; with a color of its own, the shade comes from it. What is not here, such as the metals
 * of a trophy, is the color of a thing and not of the brand.
 */
const SHADES = {
  ink: ["dark", BRAND_COLOR_DEFAULTS.dark],
  navy: ["dark", "#030846"],
  navyGlow: ["dark", "#0b1466", lighter(0.08)],
  nightSky: ["dark", "#0a1163", lighter(0.06)],
  nightWall: ["dark", "#141d7d", lighter(0.12)],
  beam: ["dark", "#1d2b8f", lighter(0.16)],
  nightFront: ["dark", "#2b3aa6", lighter(0.22)],
  seaFront: ["dark", "#2d3389", lighter(0.18)],
  cream: ["light", BRAND_COLOR_DEFAULTS.light],
  paper: ["light", "#fafafa"],
  paperClear: ["light", "#fafafa00", (color: string) => `${color}00`],
  sky: ["sky", BRAND_COLOR_DEFAULTS.sky],
  skyPlain: ["sky", "#a3d5ff"],
  skyTop: ["sky", "#d9edfb", lighter(0.56)],
  seaBack: ["sky", "#8fc7ec", darker(0.1)],
  seaMiddle: ["sky", "#5f8fe0", darker(0.3)],
  red: ["accent", BRAND_COLOR_DEFAULTS.accent],
  redPost: ["accent", "#b51f24"],
  redFold: ["accent", "#7d1600", darker(0.35)],
  yellow: ["highlight", BRAND_COLOR_DEFAULTS.highlight],
} as const satisfies Record<string, Shade>;
export type BrandShade = keyof typeof SHADES;

export const brandShades = (colors: BrandColors): Record<BrandShade, string> =>
  Object.fromEntries(
    Object.entries<Shade>(SHADES).map(([name, [color, value, derive]]) => {
      const own = colors[color];
      return [name, own ? (derive?.(own) ?? own) : value];
    }),
  ) as Record<BrandShade, string>;

/** The words the templates write in one shade over another, by the colors they come from. */
const TEXT_PAIRS = [
  [
    ["dark", "light"],
    ["ink", "cream"],
    ["paper", "navyGlow"],
    ["paper", "beam"],
  ],
  [
    ["dark", "sky"],
    ["ink", "sky"],
    ["navy", "skyPlain"],
    ["skyPlain", "navyGlow"],
  ],
  [
    ["dark", "highlight"],
    ["ink", "yellow"],
  ],
  [
    ["light", "accent"],
    ["cream", "red"],
  ],
  [
    ["accent", "sky"],
    ["red", "skyTop"],
  ],
] as const;
/** Always large: the time of an activity or a meal, and the name of a prize. */
const LARGE_TEXT_PAIRS = [
  [
    ["accent", "highlight"],
    ["red", "yellow"],
  ],
] as const;

export type UnreadableBrandPair = (typeof TEXT_PAIRS | typeof LARGE_TEXT_PAIRS)[number][0];
type TextPair = readonly [
  pair: UnreadableBrandPair,
  ...texts: (readonly [text: BrandShade, ground: BrandShade])[],
];

/** WCAG AA for normal text, and for large text. */
const LEAST_CONTRAST = 4.5;
const LEAST_LARGE_CONTRAST = 3;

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
export function unreadableBrandPairs(colors: BrandColors): UnreadableBrandPair[] {
  const shades = brandShades(colors);
  const isHard =
    (least: number) =>
    ([, ...texts]: TextPair) =>
      texts.some(([text, ground]) => contrast(shades[text], shades[ground]) < least);
  return [
    ...TEXT_PAIRS.filter(isHard(LEAST_CONTRAST)),
    ...LARGE_TEXT_PAIRS.filter(isHard(LEAST_LARGE_CONTRAST)),
  ].map(([pair]) => pair);
}

/**
 * The colors that `dark` is not darker than. Contrast is the same both ways, and with these the
 * other way round a QR code is light on dark, which many scanners do not read.
 */
export function brandColorsUnderDark(colors: BrandColors): BrandColor[] {
  const all = { ...BRAND_COLOR_DEFAULTS, ...colors };
  return (["light", "sky", "highlight"] as const).filter(
    (color) => luminance(all[color]) <= luminance(all.dark),
  );
}
