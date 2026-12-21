/**
 * A deployment rebrands by pointing these at its own files under `public/`, or sets
 * `BRAND_ARTWORK` to `null` (docs/design-web.md § Branding a deployment).
 */
interface Art {
  src: string;
  width: number;
  height: number;
}

export interface BrandArtwork {
  cloud: Art;
  /**
   * Needs a transparent background and feet on the bottom edge: it stands on the
   * auth footer's line.
   */
  mascot: Art;
}

export const BRAND_ARTWORK: BrandArtwork | null = {
  cloud: { src: "/errors/nube.png", width: 900, height: 457 },
  mascot: { src: "/errors/emilia-404.png", width: 310, height: 720 },
};

/** Drawn as a mask in the text colour, so it needs a single-colour file. */
export const BRAND_EVENT_LOCKUP = {
  src: "/brand/hackudc-lockup.svg",
  width: 2004.75,
  height: 306.68,
  label: "HackUDC 2027",
} as const;

/** TrueType fonts because the share image renderer cannot read woff2. */
export const BRAND_SHARE = {
  lockup: BRAND_EVENT_LOCKUP,
  /** `towerAxis` is the lighthouse's centre as a fraction of the width. */
  mark: { src: "/icons/brand-mark.svg", width: 431.4, height: 378, towerAxis: 0.5 },
  fonts: [
    { src: "/fonts/hackudc-2027/arvo-regular.ttf", weight: 400 },
    { src: "/fonts/hackudc-2027/arvo-bold.ttf", weight: 700 },
  ],
} as const;
