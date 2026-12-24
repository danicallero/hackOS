import {
  SymbolView as ExpoSymbolView,
  type SymbolViewProps as ExpoSymbolViewProps,
} from "expo-symbols";
import { Platform, View } from "react-native";
import { ANDROID_SYMBOL_NAMES, type SymbolName } from "@/lib/symbol-names";
import { colors } from "@/theme/colors";

export type SymbolViewProps = Omit<ExpoSymbolViewProps, "name"> & { name: SymbolName };

/**
 * A row with no label of its own is read as the text inside it. iOS adds the name it gives each
 * SF Symbol ("add", "tab") and Android the glyph, and `accessible={false}` stops neither. (#1948)
 */
const UNREAD = {
  accessible: false,
  accessibilityElementsHidden: true,
  importantForAccessibility: "no-hide-descendants",
} as const;

export function SymbolView(props: SymbolViewProps) {
  const reading = props.accessibilityLabel
    ? { accessible: true, accessibilityLabel: props.accessibilityLabel }
    : UNREAD;
  if (Platform.OS !== "android") {
    return <ExpoSymbolView type="hierarchical" {...props} {...reading} />;
  }
  const { accessibilityLabel: _, style, ...drawing } = props;
  const size = props.size ?? 24;
  const isBadge = props.name === "bell.badge" || props.name === "bell.badge.fill";
  const symbol = (
    <ExpoSymbolView
      type="hierarchical"
      {...drawing}
      name={{ android: ANDROID_SYMBOL_NAMES[props.name], ios: props.name }}
    />
  );
  if (!isBadge) {
    return (
      <View {...reading} style={[{ height: size, width: size }, style]}>
        {symbol}
      </View>
    );
  }

  const dotSize = Math.round(size * 0.32);
  const dotOffset = Math.round(size * 0.04);
  const dotColor =
    props.tintColor === "white" || props.tintColor === "#ffffff"
      ? "white"
      : (colors.accent as string);

  return (
    <View
      {...reading}
      style={[{ alignItems: "center", height: size, justifyContent: "center", width: size }, style]}
    >
      {symbol}
      <View
        testID="android-notification-badge-dot"
        style={{
          backgroundColor: dotColor,
          borderRadius: dotSize / 2,
          height: dotSize,
          position: "absolute",
          right: dotOffset,
          top: dotOffset,
          width: dotSize,
        }}
      />
    </View>
  );
}
