import { createElement, type ReactElement } from "react";
import { View } from "react-native";
import { type PaneBarItem, withBarGaps } from "@/lib/pane-header-items";

/**
 * H55: a page draws its own title, and the native one only names it for the back button after it.
 * UIKit draws the text of any title it is given, and a transparent one is still a second heading for
 * VoiceOver; a title view of ours takes its place.
 */
export function hiddenBarTitle(): ReactElement {
  return createElement(View, {
    accessibilityElementsHidden: true,
    collapsable: false,
    importantForAccessibility: "no-hide-descendants",
    style: { height: 1, width: 1 },
  });
}

/**
 * H55: the bar over a page that draws its own title: clear at rest, with UIKit's scroll-edge blur.
 * The title stays populated, since UIKit uses the navigation item to extend that edge under the bar.
 * The screen's first native child must remain its ScrollView or FlatList.
 */
export function fixedScrollHeaderOptions(title: string) {
  return {
    title,
    headerTitle: hiddenBarTitle,
    headerShown: true,
    headerLargeTitle: false,
    headerTransparent: true,
    // Let the native transparent bar own its scroll-edge appearance.
    headerStyle: undefined,
    headerBlurEffect: "none",
    headerShadowVisible: false,
    scrollEdgeEffects: { top: "soft" },
  } as const;
}

/**
 * H55: native-stack options of a pane's root screen. The pane's page draws its own title, so the bar
 * holds only the screen's actions, each its own glass circle.
 */
export function paneRootHeaderOptions({
  title,
  trailing,
}: {
  title: string;
  trailing: Array<Exclude<PaneBarItem, { type: "spacing" }>>;
}) {
  return {
    ...fixedScrollHeaderOptions(title),
    unstable_headerRightItems: () => withBarGaps(trailing),
  };
}
