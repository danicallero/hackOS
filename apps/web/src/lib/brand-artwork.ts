/**
 * Illustration for the auth footer and the error pages. A deployment rebrands
 * them by pointing these entries at its own files under `public/`, or sets
 * `BRAND_ARTWORK` to `null` for none; the palette itself lives in
 * `styles/theme.css`. See docs/design-web.md § Branding a deployment.
 */
interface Art {
  src: string;
  width: number;
  height: number;
}

export interface BrandArtwork {
  /** Soft shape behind the mascot on the error pages. */
  cloud: Art;
  /** Standing figure with a transparent background and its feet on the bottom edge: rests on the auth footer's line and fills the error pages. */
  mascot: Art;
}

export const BRAND_ARTWORK: BrandArtwork | null = {
  cloud: { src: "/errors/nube.png", width: 900, height: 457 },
  mascot: { src: "/errors/emilia-404.png", width: 310, height: 720 },
};

/**
 * The edition's lockup: the event's own mark where a screen speaks for the event
 * rather than the product (the onboarding journey, the link share card). Drawn
 * as a mask in the surrounding text colour, so it needs a single-colour file.
 */
export const BRAND_EVENT_LOCKUP = {
  src: "/brand/hackudc-lockup.svg",
  width: 2004.75,
  height: 306.68,
  label: "HackUDC 2027",
} as const;

/**
 * The link share card (app/og): the event lockup, the mark drawn oversized, and
 * TrueType copies of the display face because the image renderer cannot read woff2.
 */
export const BRAND_SHARE = {
  lockup: BRAND_EVENT_LOCKUP,
  /** `towerAxis` is the lighthouse's centre as a fraction of the width: it sits on the card's edge. */
  mark: { src: "/icons/brand-mark.svg", width: 431.4, height: 378, towerAxis: 0.5 },
  fonts: [
    { src: "/fonts/hackudc-2027/arvo-regular.ttf", weight: 400 },
    { src: "/fonts/hackudc-2027/arvo-bold.ttf", weight: 700 },
  ],
} as const;
