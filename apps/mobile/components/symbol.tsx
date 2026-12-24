import {
  SymbolView as ExpoSymbolView,
  type SymbolViewProps as ExpoSymbolViewProps,
} from "expo-symbols";
import { Platform, View } from "react-native";
import { ANDROID_SYMBOL_NAMES, type SymbolName } from "@/lib/symbol-names";
import { colors } from "@/theme/colors";

export type SymbolViewProps = Omit<ExpoSymbolViewProps, "name"> & { name: SymbolName };

export function SymbolView(props: SymbolViewProps) {
  if (Platform.OS !== "android") {
    return <ExpoSymbolView type="hierarchical" {...props} />;
  }
  const isBadge = props.name === "bell.badge" || props.name === "bell.badge.fill";
  const symbol = (
    <ExpoSymbolView
      type="hierarchical"
      {...props}
      name={{ android: ANDROID_SYMBOL_NAMES[props.name], ios: props.name }}
    />
  );
  if (!isBadge) {
    return symbol;
  }

  const size = typeof props.size === "number" ? props.size : 22;
  const dotSize = Math.round(size * 0.32);
  const dotOffset = Math.round(size * 0.04);
  const dotColor =
    props.tintColor === "white" || props.tintColor === "#ffffff"
      ? "white"
      : (colors.accent as string);

  return (
    <View
      accessible={false}
      style={{
        alignItems: "center",
        height: size,
        justifyContent: "center",
        position: "relative",
        width: size,
      }}
    >
      {symbol}
      <View
        accessible={false}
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
