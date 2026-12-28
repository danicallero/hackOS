import {
  BRAND_COLOR_DEFAULTS,
  type BrandColor,
  type BrandColors,
} from "@hackos/shared/brand-colors";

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
 * of the medals or the light of the beacon, is the color of a thing and not of the brand.
 */
const SHADES = {
  ink: ["dark", BRAND_COLOR_DEFAULTS.dark],
  navy: ["dark", "#030846"],
  navyGlow: ["dark", "#0b1466", lighter(0.08)],
  seaFront: ["dark", "#2d3389", lighter(0.18)],
  cream: ["light", BRAND_COLOR_DEFAULTS.light],
  paper: ["light", "#fafafa"],
  paperClear: ["light", "#fafafa00", (color: string) => `${color}00`],
  sky: ["sky", BRAND_COLOR_DEFAULTS.sky],
  skyPlain: ["sky", "#a3d5ff"],
  skyTop: ["sky", "#d9edfb", lighter(0.56)],
  seaBack: ["sky", "#8fc7ec", darker(0.1)],
  seaMiddle: ["sky", "#6aaedd", darker(0.25)],
  red: ["accent", BRAND_COLOR_DEFAULTS.accent],
  redPost: ["accent", "#b51f24"],
  redFold: ["accent", "#7d1600", darker(0.35)],
  yellow: ["highlight", BRAND_COLOR_DEFAULTS.highlight],
  yellowEdge: ["highlight", "#dba53a", darker(0.18)],
} as const satisfies Record<string, Shade>;

type ShadeName = keyof typeof SHADES;

/** How a template writes a color in its CSS and its inline SVG. */
export const shade = (name: ShadeName) => `var(--brand-${name})`;

/** What gives those names their values in a piece. */
export function shadesCss(colors: BrandColors): string {
  const values = Object.entries<Shade>(SHADES).map(([name, [color, value, derive]]) => {
    const own = colors[color];
    return `--brand-${name}: ${own ? (derive?.(own) ?? own) : value};`;
  });
  return `:root { ${values.join(" ")} }`;
}
