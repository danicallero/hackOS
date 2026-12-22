/**
 * Layout for participant surfaces (H55, H59): symmetric size-class gutters and a readable,
 * centered content column, so header and body share one leading edge at every window size.
 * Navigators stay full width; only content panes are bounded (R028).
 */
import { useWindowDimensions } from "react-native";
import { isAccessibilityTextSize } from "@/theme/dynamic-type";
import { readableContentWidth, screenGutter } from "@/theme/layout";
import { columnCount, FORM_MAX_WIDTH, tileWidth } from "@/theme/pane-width";
import { windowSizeClass } from "@/theme/window-size";

export type ContentKind = "form" | "detail" | "list" | "grid";

export interface ReadableContentStyle {
  alignSelf: "center" | "flex-start";
  maxWidth: number;
  paddingHorizontal: number;
  width: "100%";
}

export interface ParticipantLayout {
  gutter: number;
  /** Gutters included. */
  columnWidth: number;
  innerWidth: number;
  /** Accessibility text size: side-by-side rows should stack. */
  stacked: boolean;
  content: ReadableContentStyle;
  columns: (minTile: number, gap: number, max?: number) => number;
  tile: (columns: number, gap: number) => number;
}

export function participantLayout(
  windowWidth: number,
  fontScale: number,
  kind: ContentKind,
  /** The page has no leading native title to line up under (a sheet, an onboarding step). */
  centered = false,
): ParticipantLayout {
  const gutter = screenGutter(windowWidth);
  // Forms are narrowest. Single-column lists and details stay in the readable column: a row
  // stretched across a tablet or Mac window parts its title from its trailing metadata. Only a
  // grid, which adds columns instead of widening rows, uses the whole expanded window.
  const cap =
    kind === "form"
      ? FORM_MAX_WIDTH + gutter * 2
      : kind === "grid" && windowSizeClass(windowWidth) === "expanded"
        ? windowWidth
        : readableContentWidth(windowWidth);
  const columnWidth = Math.min(windowWidth, cap);
  // A narrow form centered in an expanded window leaves the native title at the window edge and
  // the body in the middle of an empty canvas. There it starts at the leading edge, under the title.
  const alignSelf =
    kind === "form" && !centered && windowSizeClass(windowWidth) === "expanded"
      ? "flex-start"
      : "center";
  const innerWidth = columnWidth - gutter * 2;
  return {
    columnWidth,
    columns: (minTile, gap, max) => columnCount(innerWidth, minTile, gap, max),
    content: { alignSelf, maxWidth: cap, paddingHorizontal: gutter, width: "100%" },
    gutter,
    innerWidth,
    stacked: isAccessibilityTextSize(fontScale),
    tile: (columns, gap) => tileWidth(innerWidth, columns, gap),
  };
}

export function useParticipantLayout(
  kind: ContentKind = "list",
  centered = false,
): ParticipantLayout {
  const { width, fontScale } = useWindowDimensions();
  return participantLayout(width, fontScale, kind, centered);
}
