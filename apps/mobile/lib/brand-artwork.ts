import { type AppMascotArtKind, EMILIA_APP_ART, EMILIA_ART } from "@hackos/shared/mascot-art";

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

export type EmptyArtKind = AppMascotArtKind;

/** The mascot on empty screens. `null` leaves their system symbols. */
export const BRAND_ARTWORK: { emptyArt: Record<EmptyArtKind, readonly string[]> } | null = {
  emptyArt: { ...EMILIA_ART, ...EMILIA_APP_ART },
};
