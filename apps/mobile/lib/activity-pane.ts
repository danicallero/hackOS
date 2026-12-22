/** H22, H55, H59. */

/** Overlay padding the result card keeps clear of the pane edges, top and bottom together. */
export const RESULT_CARD_VERTICAL_PADDING = 40;

export function parseActivityId(raw: string | string[] | undefined): number | null {
  const value = Array.isArray(raw) ? raw[0] : raw;
  if (value === undefined || !/^\d+$/.test(value)) return null;
  const id = Number(value);
  return Number.isSafeInteger(id) && id > 0 ? id : null;
}

export function isActivitySelected(
  twoPane: boolean,
  selectedId: number | null,
  itemId: number,
): boolean {
  return twoPane && selectedId !== null && selectedId === itemId;
}

/** The embedded scanner measures its pane, so the card never reaches under the list. */
export function resultCardMaxHeight(input: {
  windowHeight: number;
  insetsTop: number;
  insetsBottom: number;
  tabBarBottomInset: number;
  /** Measured pane height and the title band above the overlay; null for the full-screen route. */
  pane: { height: number | null; band: number } | null;
}): number {
  const { windowHeight, insetsTop, insetsBottom, tabBarBottomInset, pane } = input;
  if (pane === null) {
    return (
      windowHeight - insetsTop - insetsBottom - tabBarBottomInset - RESULT_CARD_VERTICAL_PADDING
    );
  }
  const height = pane.height ?? windowHeight - insetsTop - insetsBottom;
  return Math.max(0, height - pane.band - tabBarBottomInset - RESULT_CARD_VERTICAL_PADDING);
}
