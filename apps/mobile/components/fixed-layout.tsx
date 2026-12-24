import type { ReactNode } from "react";
import {
  type LayoutChangeEvent,
  ScrollView,
  type StyleProp,
  useWindowDimensions,
  View,
  type ViewStyle,
} from "react-native";
import { isAccessibilityTextSize } from "@/theme/dynamic-type";

/**
 * H55, #1906: a screen laid out to fit its window. Accessibility text outgrows any window, so
 * there it scrolls: an action pushed past the bottom edge could not be reached.
 */
export function FixedLayout({
  children,
  contentStyle,
  onLayout,
  testID,
}: {
  children: ReactNode;
  contentStyle?: StyleProp<ViewStyle>;
  onLayout?: (event: LayoutChangeEvent) => void;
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
    <ScrollView
      alwaysBounceVertical={false}
      automaticallyAdjustKeyboardInsets
      contentContainerStyle={[{ flexGrow: 1 }, contentStyle]}
      contentInsetAdjustmentBehavior="never"
      keyboardShouldPersistTaps="handled"
      onLayout={onLayout}
      style={{ flex: 1 }}
      testID={testID}
    >
      {children}
    </ScrollView>
  );
}
