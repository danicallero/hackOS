/**
 * Layout of the Activities list/detail window (H22, H55, H59), the same geometry as the Schedule
 * two-pane: the list pane keeps `resolveListPaneWidth`, the scanner pane gets the rest, each draws
 * its own title band, and the bar's trailing buttons keep clear of the scanner band.
 */
import { Platform, useWindowDimensions } from "react-native";
import { useBookCrease } from "@/theme/fold-region";
import { resolveListPaneWidth } from "@/theme/pane-width";
import { SCREEN_TITLE, SCREEN_TITLE_CENTER, twoPaneBandHeight } from "@/theme/screen-title";
import { listDetailLayout } from "@/theme/window-size";

/** Room the native/legacy bar's trailing buttons (filter, search) take over the scanner band. */
export const PANE_TOOLBAR_RESERVE = 136;

export const PANE_BAND_INSET = 20;

export const PANE_CONTROL_HEIGHT = 44;

export const PANE_CONTROL_TOP = SCREEN_TITLE_CENTER - PANE_CONTROL_HEIGHT / 2;

export const PANE_TITLE_TOP = SCREEN_TITLE_CENTER - SCREEN_TITLE.lineHeight / 2;

export interface ActivityPaneLayout {
  twoPane: boolean;
  listWidth: number;
  /** Crease the scanner pane keeps clear of on a book-pose foldable. */
  gutter: number;
  band: number;
}

export function useActivityPaneLayout(): ActivityPaneLayout {
  const { width, height, fontScale } = useWindowDimensions();
  const crease = useBookCrease();
  const layout = listDetailLayout(width, height, Platform.OS, crease);
  return {
    twoPane: layout.enabled,
    listWidth: resolveListPaneWidth(width, layout, crease),
    gutter: layout.gutter,
    band: twoPaneBandHeight(fontScale),
  };
}
