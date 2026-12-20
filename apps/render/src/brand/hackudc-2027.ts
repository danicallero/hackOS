import type { BrandAsset, BrandLibrary } from "./library.js";

const LOGO_SIZES = {
  horizontal: { width: 2004.75, height: 306.68 },
  compact: { width: 956.32, height: 378 },
  vertical: { width: 431.42, height: 702.12 },
} as const;

/** The colours of the official pack (hackudc.com/brand), used as they come, never recoloured. */
export const LOGO_COLOURS = ["navy", "cream", "blue", "red", "black"] as const;

export type LogoLayout = keyof typeof LOGO_SIZES;
export type LogoColour = (typeof LOGO_COLOURS)[number];

export const logoKey = (layout: LogoLayout, colour: LogoColour) => `${layout}-${colour}`;

const logos = Object.fromEntries(
  Object.entries(LOGO_SIZES).flatMap(([layout, size]) =>
    LOGO_COLOURS.map((colour): [string, BrandAsset] => [
      `${layout}-${colour}`,
      {
        source: { from: "brand-dir", path: `logos/hackudc-2027-${layout}-${colour}.svg` },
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
  },
  logos,
  mark: repo("apps/web/public/icons/brand-mark.svg", 431.4, 378),
  characters: {
    emilia: brandDir("characters/emilia.png", 1600, 1359),
    emiliaKick: brandDir("characters/emilia-kick.png", 1364, 1600),
    emiliaWave: brandDir("characters/emilia-wave.png", 700, 821),
    emiliaStanding: repo("apps/web/public/errors/emilia-404.png", 310, 720),
    crab: brandDir("characters/crab.png", 1424, 571),
    crabLaptop: brandDir("characters/crab-laptop.png", 1244, 920),
    shrimp: brandDir("characters/shrimp.png", 642, 465),
    scallop: brandDir("characters/scallop.png", 1600, 535),
  },
  illustrations: {
    cloud: repo("apps/web/public/errors/nube.png", 900, 457),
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
  },
};
