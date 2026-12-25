import type { NativeStackNavigationOptions } from "expo-router/native-stack";
import type { ComponentProps, ReactNode } from "react";
import { Platform, StyleSheet, useWindowDimensions, View } from "react-native";
import Animated from "react-native-reanimated";
import { NATIVE_PANE_STACK, PaneNativeStack } from "@/components/pane-native-stack";
import { PanePlaceholder } from "@/components/pane-placeholder";
import { useAnimatedPaneWidth } from "@/lib/use-animated-pane-width";
import { colors } from "@/theme";
import { useBookCrease } from "@/theme/fold-region";
import { resolveListPaneWidth } from "@/theme/pane-width";
import { listDetailLayout } from "@/theme/window-size";

export interface TwoPaneLayout {
  /** The window has room for the list and what it opens, side by side. */
  enabled: boolean;
  /** Each pane is its own iOS native stack, with its title and buttons in its own bar. */
  native: boolean;
  listWidth: number;
  /** The crease of a phone held like a book, which stays clear of both panes. */
  gutter: number;
}

/** `nativeBars: false` keeps the drawn bars where the screen has no native bar to give its panes. */
export function useTwoPane({ nativeBars = true }: { nativeBars?: boolean } = {}): TwoPaneLayout {
  const { width, height } = useWindowDimensions();
  const crease = useBookCrease();
  const layout = listDetailLayout(width, height, Platform.OS, crease);
  const native = layout.enabled && NATIVE_PANE_STACK && nativeBars;
  return {
    enabled: layout.enabled,
    native,
    listWidth: resolveListPaneWidth(width, layout, crease, native),
    gutter: layout.gutter,
  };
}

/**
 * H18, H22-H26, H47, H55: a list and what it opens. The list keeps its place in the tree at every
 * width, so a fold or a rotation never remounts it.
 */
export function TwoPane({
  layout,
  children,
  clipList = false,
  listPaddingTop,
  detail,
  detailOverlay,
  onDetailWidth,
  placeholder,
  placeholderBar,
}: {
  layout: TwoPaneLayout;
  /** The list. */
  children: ReactNode;
  /** For a list that slides something in from its edge, which must not cross the divider. */
  clipList?: boolean;
  listPaddingTop?: number;
  /** What the list opened, or null while nothing is chosen. */
  detail: ReactNode;
  /** Drawn over the detail and over the placeholder. */
  detailOverlay?: ReactNode;
  onDetailWidth?: (width: number) => void;
  placeholder: ComponentProps<typeof PanePlaceholder>;
  /** The placeholder's own native bar, so it stays level with the list's. */
  placeholderBar?: NativeStackNavigationOptions;
}) {
  const { enabled, gutter, listWidth, native } = layout;
  const listStyle = useAnimatedPaneWidth(listWidth);
  return (
    <View style={{ flex: 1, flexDirection: "row" }}>
      <Animated.View
        testID="list-pane"
        style={[
          {
            flex: enabled ? 0 : 1,
            overflow: clipList ? "hidden" : "visible",
            paddingTop: listPaddingTop,
          },
          enabled ? listStyle : null,
        ]}
      >
        {children}
      </Animated.View>
      {enabled ? (
        <View
          testID="detail-pane"
          onLayout={({ nativeEvent }) => onDetailWidth?.(nativeEvent.layout.width)}
          style={{
            borderLeftColor: colors.separator,
            borderLeftWidth: StyleSheet.hairlineWidth,
            flex: 1,
            // The crease stays page colour; the hairline and the detail start after it.
            marginLeft: gutter,
          }}
        >
          {detail ??
            (placeholderBar ? (
              <PaneNativeStack enabled={native} rootOptions={placeholderBar}>
                <PanePlaceholder {...placeholder} />
              </PaneNativeStack>
            ) : (
              <PanePlaceholder {...placeholder} />
            ))}
          {detailOverlay}
        </View>
      ) : null}
    </View>
  );
}
