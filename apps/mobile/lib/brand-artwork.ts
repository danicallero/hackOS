import { EMILIA_ART, type MascotArtKind } from "@hackos/shared/mascot-art";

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

/** The mascot on empty states; `null` draws the generic art and symbols. */
export const BRAND_MASCOT: Record<MascotArtKind, readonly string[]> | null = EMILIA_ART;
