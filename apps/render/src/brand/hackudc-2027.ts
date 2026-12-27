import type { BrandAsset, BrandLibrary } from "./library.js";

const LOGO_SIZES = {
  horizontal: { width: 2004.75, height: 306.68 },
  compact: { width: 956.32, height: 378 },
  vertical: { width: 431.42, height: 702.12 },
} as const;

/** The colors of the official pack (hackudc.com/brand), used as they come, never recolored. */
export const LOGO_COLORS = ["navy", "cream", "blue", "red", "black"] as const;

export type LogoLayout = keyof typeof LOGO_SIZES;
export type LogoColor = (typeof LOGO_COLORS)[number];

export const logoKey = (layout: LogoLayout, color: LogoColor) => `${layout}-${color}`;

const logos = Object.fromEntries(
  Object.entries(LOGO_SIZES).flatMap(([layout, size]) =>
    LOGO_COLORS.map((color): [string, BrandAsset] => [
      `${layout}-${color}`,
      {
        source: { from: "brand-dir", path: `logos/hackudc-2027-${layout}-${color}.svg` },
        ...size,
      },
    ]),
  ),
);

const brandDir = (path: string, width: number, height: number): BrandAsset => ({
  source: { from: "brand-dir", path },
  width,
  height,
});

const repo = (path: string, width: number, height: number): BrandAsset => ({
  source: { from: "repo", path },
  width,
  height,
});

const inter = (weight: number) => ({
  weight,
  source: {
    from: "package" as const,
    specifier: `@fontsource/inter/files/inter-latin-${weight}-normal.woff2`,
  },
});

/**
 * #1420: the HackUDC 2027 library for campaign pieces. Palette and type follow
 * `apps/web/src/styles/theme.css` and hackudc.com/brand (Arvo for titles only, Inter for
 * the rest); the folder layout for the files outside git is in docs/campaign-render.md.
 */
export const HACKUDC_2027: BrandLibrary = {
  id: "hackudc-2027",
  palette: {
    navy: "#030846",
    cream: "#fafafa",
    sky: "#a3d5ff",
    red: "#bf2100",
    yellow: "#f5dc8f",
    black: "#000000",
  },
  fonts: {
    display: {
      family: "Arvo",
      files: [
        {
          weight: 400,
          source: { from: "repo", path: "apps/web/public/fonts/hackudc-2027/arvo-regular.woff2" },
        },
        {
          weight: 700,
          source: { from: "repo", path: "apps/web/public/fonts/hackudc-2027/arvo-bold.woff2" },
        },
      ],
    },
    text: { family: "Inter", files: [inter(400), inter(600), inter(700)] },
    heavy: { family: "Inter", files: [inter(800), inter(900)] },
  },
  logos,
  mark: repo("apps/web/public/icons/brand-mark.svg", 431.4, 378),
  /**
   * Emilia is the 2027 gull; the scallop, octopus, laptop crab and shrimp are the mascots of
   * 2023 to 2026 (Rosalía, Manuel, Arsenio and Castelao on hackudc.com). Files are trimmed
   * to the drawing, so a box of the declared size holds no empty margin.
   */
  characters: {
    emilia: brandDir("characters/emilia.png", 559, 1331),
    emiliaKick: brandDir("characters/emilia-kick.png", 1363, 1600),
    emiliaWave: brandDir("characters/emilia-wave.png", 700, 821),
    emiliaStanding: repo("apps/web/public/errors/emilia-404.png", 310, 720),
    crab: brandDir("characters/crab.png", 1145, 554),
    crabLaptop: brandDir("characters/crab-laptop.png", 730, 901),
    shrimp: brandDir("characters/shrimp.png", 642, 359),
    scallop: brandDir("characters/scallop.png", 531, 486),
    octopus: brandDir("characters/octopus.png", 946, 996),
  },
  illustrations: {
    cloud: brandDir("illustrations/cloud.png", 900, 457),
    lighthouse: brandDir("illustrations/lighthouse.svg", 253.25, 383.43),
    streetlight: brandDir("illustrations/streetlight.svg", 762.57524, 801.76925),
    seagullWingsUp: brandDir("illustrations/seagull-wings-up.svg", 430.29, 395.3),
    seagullWingsDown: brandDir("illustrations/seagull-wings-down.svg", 430.29, 395.3),
    compassRose: brandDir("illustrations/compass-rose.png", 1600, 1186),
    gallery1: brandDir("illustrations/gallery-1.svg", 989.53, 441.4),
    gallery2: brandDir("illustrations/gallery-2.svg", 989.94, 987.2),
    gallery3: brandDir("illustrations/gallery-3.svg", 989.94, 458.94),
    gallery4: brandDir("illustrations/gallery-4.svg", 960.3, 291.43),
    gallery5: brandDir("illustrations/gallery-5.svg", 969.33, 216.87),
    trophy: repo("apps/render/art/trophy.png", 560, 626),
    bus: repo("apps/render/art/bus.png", 1200, 662),
    laptop: repo("apps/render/art/laptop.png", 900, 441),
    burger: repo("apps/render/art/burger.png", 700, 611),
    churros: repo("apps/render/art/churros.png", 900, 630),
    tortilla: repo("apps/render/art/tortilla.png", 900, 483),
  },
  /**
   * Emilia wearing the lit V16 beacon, from the "few places left" notice of hackudc.com: one
   * turn of the light, starting at the darkest drawing. They keep the light around her, so
   * these are not trimmed.
   */
  sequences: {
    emiliaBeacon: Array.from({ length: 9 }, (_, index) =>
      brandDir(`characters/emilia-beacon-${index + 1}.png`, 560, 760),
    ),
  },
  /**
   * As on the 2027 registration poster: GPUL organizes, UDC and AMTEGA collaborate, and the
   * MLH 2027 season badge from hackudc.com. UDC and AMTEGA are cut from the poster's SVG.
   * `gpulCream` is the mark on the laptop of the published share images.
   */
  partners: {
    gpul: brandDir("partners/gpul.svg", 414, 417),
    gpulCream: brandDir("partners/gpul-cream.svg", 157.11, 150.94),
    udc: brandDir("partners/udc.svg", 255, 46.5),
    amtega: brandDir("partners/amtega.svg", 264, 64.5),
    mlh: brandDir("partners/mlh-trust-badge-2027.svg", 392.79, 688),
  },
};
