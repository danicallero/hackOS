export const SCAN_DETAIL_TOP_GAP = 8;

/** H55: the hero reaches the full viewport from either a centered or leading profile column. */
export function profileHeroMargins(
  viewportWidth: number,
  headerWidth: number,
  padding: number,
  leading: boolean,
  { left = 0, right = 0 }: { left?: number; right?: number } = {},
) {
  const extra = Math.max(0, viewportWidth - headerWidth - padding * 2);
  // An asymmetric side column shifts the centered content. Keep its full-width hero centered
  // on the display instead of on the narrower content area.
  const centerOffset = (left - right) / 2;
  return {
    marginStart: -padding - (leading ? 0 : extra / 2) - (leading ? 0 : centerOffset),
    marginEnd: -padding - (leading ? extra : extra / 2) + (leading ? 0 : centerOffset),
  };
}
