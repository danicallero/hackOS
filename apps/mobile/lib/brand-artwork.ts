import { type ArtVariants, EMILIA_LOST_ART, EMILIA_SEARCH_ART } from "@hackos/shared/lost-art";

/**
 * The deployment's event artwork for the app (see BRANDING.md): the mobile counterpart of
 * the web's `apps/web/src/lib/brand-artwork.ts`. Screens read the brand from here, never
 * from a file path of their own, so another event replaces it in one place.
 */

/**
 * The edition's lockup, where a screen speaks for the event rather than the product (the
 * onboarding journey). Tinted to the surrounding ink, so it needs a single-colour file.
 */
export const BRAND_EVENT_LOCKUP = {
  source: require("@/assets/brand/hackudc-lockup.svg"),
  width: 2004.75,
  height: 306.68,
  label: "HackUDC 2027",
} as const;

/** The mascot on "not found" screens; `null` draws the generic art. */
export const BRAND_LOST_ART: ArtVariants | null = EMILIA_LOST_ART;

/** The mascot on "no results" states; `null` keeps the search symbol. */
export const BRAND_SEARCH_ART: ArtVariants | null = EMILIA_SEARCH_ART;
