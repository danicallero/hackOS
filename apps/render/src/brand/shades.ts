import { type BrandColors, type BrandShade, brandShades } from "@hackos/shared/brand-colors";

/** How a template writes a color in its CSS and its inline SVG. */
export const shade = (name: BrandShade) => `var(--brand-${name})`;

/** A shade that lets through what is behind it, with `alpha` from 0 to 1. */
export const shadeOver = (name: BrandShade, alpha: number) =>
  `color-mix(in srgb, ${shade(name)} ${alpha * 100}%, transparent)`;

/** What gives those names their values in a piece. */
export function shadesCss(colors: BrandColors): string {
  const values = Object.entries(brandShades(colors));
  return `:root { ${values.map(([name, value]) => `--brand-${name}: ${value};`).join(" ")} }`;
}
