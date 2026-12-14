import { SCREEN_TITLE_CENTER } from "@/theme/screen-title";

/** Layout of the Scanner's two-pane window (reader left, person right); see `lib/scan-pane.ts`. */

/** Space between the top band and the profile's first row. */
export const SCAN_DETAIL_TOP_GAP = 8;

/** Height of the finder header's touch row (the 44pt back and action buttons). */
export const FINDER_HEADER_ROW_HEIGHT = 44;

/** Padding `LegacyScreenHeader` adds above its row. */
const LEGACY_HEADER_TOP_PADDING = 8;

/**
 * Space above the finder's header so its back button centers on the line the pane's own title sat
 * on (`SCREEN_TITLE_CENTER`), which the finder covers.
 */
export const FINDER_HEADER_TOP =
  SCREEN_TITLE_CENTER - FINDER_HEADER_ROW_HEIGHT / 2 - LEGACY_HEADER_TOP_PADDING;

/** Leading and trailing inset of the profile pane's title, matching the profile's content gutter. */
export const SCAN_DETAIL_TITLE_INSET = 16;

/** H55: the hero reaches the full viewport from either a centered or leading profile column. */
export function profileHeroMargins(
  viewportWidth: number,
  headerWidth: number,
  padding: number,
  leading: boolean,
  sideInsets: { left: number; right: number } = { left: 0, right: 0 },
) {
  const extra = Math.max(0, viewportWidth - headerWidth - padding * 2);
  // An asymmetric side column shifts the centered content. Keep its full-width hero centered
  // on the display instead of on the narrower content area.
  const centerOffset = (sideInsets.left - sideInsets.right) / 2;
  return {
    marginStart: -padding - (leading ? 0 : extra / 2) - (leading ? 0 : centerOffset),
    marginEnd: -padding - (leading ? extra : extra / 2) + (leading ? 0 : centerOffset),
  };
}
