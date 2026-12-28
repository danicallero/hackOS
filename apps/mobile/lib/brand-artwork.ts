import { EMILIA_ART, type MascotArtKind, SAMPLE_LOGOS } from "@hackos/shared/mascot-art";

/**
 * Brand artwork is read from here, never from a file path in a screen, so another event replaces it
 * in one place (BRANDING.md).
 */

/** Tinted to the surrounding ink, so it needs a single-colour file. */
export const BRAND_EVENT_LOCKUP = {
  source: require("@/assets/brand/hackudc-lockup.svg"),
  width: 2004.75,
  height: 306.68,
  label: "HackUDC 2027",
} as const;

export type EmptyArtKind = MascotArtKind;

/** `null` leaves the system symbols. */
export const BRAND_ARTWORK: {
  /** The mascot on empty screens. */
  emptyArt: Record<EmptyArtKind, readonly string[]>;
  /** The logos of made-up companies in a tutorial (#935). */
  sampleLogos: typeof SAMPLE_LOGOS;
} | null = {
  emptyArt: EMILIA_ART,
  sampleLogos: SAMPLE_LOGOS,
};
