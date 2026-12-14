import { createElement, type ReactElement } from "react";
import { Text } from "react-native";
import { type PaneBarItem, withBarGaps } from "@/lib/pane-header-items";
import { colors } from "@/theme/colors";
import { CHROME_MAX_FONT_SIZE_MULTIPLIER } from "@/theme/dynamic-type";
import {
  NATIVE_HEADER_MEASUREMENT_FONT_SIZE,
  PANE_BAR_TOP,
  SCREEN_TITLE,
} from "@/theme/screen-title";

/**
 * The top-level title of a screen's native bar (Scanner, Activities, Schedule, Contacts): plain
 * text in `SCREEN_TITLE` with no shared glass capsule behind it, so it reads the same wherever it
 * is drawn and switching tabs never makes it jump. `inPane: false` for a title in a full-window bar. The pane stacks and the single-pane Scanner
 * build their title from this so they cannot diverge.
 */
export function screenTitleElement(
  title: string,
  { inPane = true, ...extra }: { testID?: string; numberOfLines?: number; inPane?: boolean } = {},
): ReactElement {
  return createElement(
    Text,
    {
      ...extra,
      accessibilityRole: "header",
      maxFontSizeMultiplier: CHROME_MAX_FONT_SIZE_MULTIPLIER,
      style: {
        color: colors.label,
        flexShrink: 1,
        // A pane's title sat high against its circles; the bar itself stays flush with the window top.
        ...(inPane ? { marginTop: PANE_BAR_TOP } : null),
        ...SCREEN_TITLE,
      },
    },
    title,
  );
}

/**
 * H55: a fixed section title with UIKit's scroll-edge blur, clear at rest.
 * Keep the native title populated: UIKit uses the navigation item to extend
 * its edge effect under the bar. A leading toolbar title supplies the visible
 * SCREEN_TITLE text; the centered copy is transparent instead of duplicated.
 * The screen's first native child must remain its ScrollView or FlatList.
 */
export function fixedScrollHeaderOptions(title: string, leadingTitle = true) {
  return {
    title,
    headerTitle: title,
    headerShown: true,
    headerLargeTitle: false,
    headerTransparent: true,
    // Let the native transparent bar own its scroll-edge appearance.
    headerStyle: undefined,
    headerBlurEffect: "none",
    headerShadowVisible: false,
    headerLargeTitleShadowVisible: false,
    headerTitleAlign: "left",
    headerTitleStyle: {
      ...SCREEN_TITLE,
      color: leadingTitle ? "transparent" : colors.label,
      fontSize: leadingTitle ? NATIVE_HEADER_MEASUREMENT_FONT_SIZE : SCREEN_TITLE.fontSize,
    },
    scrollEdgeEffects: { top: "soft" },
  } as const;
}

/**
 * Native-stack options of a pane's root screen: a bar without a shadow, the plain title leading
 * (its shared background hidden) and the screen's actions trailing as real bar items, each its own
 * glass circle.
 */
export function paneRootHeaderOptions({
  title,
  trailing,
}: {
  title: string;
  trailing: Array<Exclude<PaneBarItem, { type: "spacing" }>>;
}) {
  return {
    headerShadowVisible: false,
    headerStyle: { backgroundColor: colors.background },
    headerTransparent: false,
    title: "",
    unstable_headerLeftItems: () => [
      {
        type: "custom" as const,
        element: screenTitleElement(title),
        hidesSharedBackground: true,
      },
    ],
    unstable_headerRightItems: () => withBarGaps(trailing),
  };
}
