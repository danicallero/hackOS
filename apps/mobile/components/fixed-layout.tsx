import type { ReactNode, Ref } from "react";
import {
  type LayoutChangeEvent,
  type NativeScrollEvent,
  type NativeSyntheticEvent,
  type ScrollView,
  type StyleProp,
  useWindowDimensions,
  View,
  type ViewStyle,
} from "react-native";
import { KeyboardScrollView } from "@/components/keyboard-scroll-view";
import { isAccessibilityTextSize } from "@/theme/dynamic-type";

/**
 * H55, #1906: a screen laid out to fit its window. Accessibility text outgrows any window, so
 * there it scrolls: an action pushed past the bottom edge could not be reached.
 */
export function FixedLayout({
  children,
  contentStyle,
  onLayout,
  onScroll,
  scrollRef,
  testID,
}: {
  children: ReactNode;
  contentStyle?: StyleProp<ViewStyle>;
  onLayout?: (event: LayoutChangeEvent) => void;
  onScroll?: (event: NativeSyntheticEvent<NativeScrollEvent>) => void;
  scrollRef?: Ref<ScrollView>;
  testID?: string;
}) {
  const { fontScale } = useWindowDimensions();
  if (!isAccessibilityTextSize(fontScale)) {
    return (
      <View onLayout={onLayout} style={[{ flex: 1, minHeight: 0 }, contentStyle]} testID={testID}>
        {children}
      </View>
    );
  }
  return (
    <KeyboardScrollView
      alwaysBounceVertical={false}
      contentContainerStyle={[{ flexGrow: 1 }, contentStyle]}
      contentInsetAdjustmentBehavior="never"
      onLayout={onLayout}
      onScroll={onScroll}
      ref={scrollRef}
      scrollEventThrottle={16}
      style={{ flex: 1 }}
      testID={testID}
    >
      {children}
    </KeyboardScrollView>
  );
}
