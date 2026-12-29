import {
  EMILIA_ART,
  EMILIA_ART_NAMES,
  EMILIA_FRIENDS,
  EMILIA_STANDING,
  type MascotArtKind,
  SAMPLE_LOGOS,
} from "@hackos/shared/mascot-art";

/**
 * A deployment rebrands by pointing these at its own files under `public/`, or sets
 * `BRAND_ARTWORK` to `null` (docs/design/web.md § Branding a deployment).
 */
export interface BrandArtwork {
  /** Walks on the auth footer's line, in the empty-state set's style. */
  mascot: typeof EMILIA_STANDING;
  /** Stand still at the other end of that line. */
  mascotFriends: typeof EMILIA_FRIENDS;
  /** The mascot on the empty-state kinds it draws, as SVG markup of that set. */
  emptyArt: Record<MascotArtKind, readonly string[]>;
  /** What each of those drawings is called, in the same order. */
  emptyArtNames: Record<MascotArtKind, readonly string[]>;
  /** The logos of made-up companies. */
  sampleLogos: typeof SAMPLE_LOGOS;
}

export const BRAND_ARTWORK: BrandArtwork | null = {
  mascot: EMILIA_STANDING,
  mascotFriends: EMILIA_FRIENDS,
  emptyArt: EMILIA_ART,
  emptyArtNames: EMILIA_ART_NAMES,
  sampleLogos: SAMPLE_LOGOS,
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
