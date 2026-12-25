import type { ReactNode } from "react";
import { type FlexAlignType, useWindowDimensions, View, type ViewStyle } from "react-native";
import { space } from "@/theme";
import { isAccessibilityTextSize } from "@/theme/dynamic-type";

/** Yoga may start a `flex: 1` box at a content width it measured before, and React Native never shrinks it. */
export const FILL = { flex: 1, flexShrink: 1 } as const;

/**
 * A name with something that keeps its own width beside it: a pill, a time, a value, a text button.
 * At accessibility text sizes that part goes under the name, which otherwise gets too little room
 * and breaks inside its words (#1914).
 */
export function TitleLine({
  children,
  trailing,
  align = "center",
  gap = space.sm,
  style,
}: {
  children: ReactNode;
  trailing?: ReactNode;
  align?: FlexAlignType;
  gap?: number;
  style?: ViewStyle;
}) {
  const stacked = isAccessibilityTextSize(useWindowDimensions().fontScale);
  return (
    <View
      style={[
        stacked ? { gap: space.xs } : { alignItems: align, flexDirection: "row", gap },
        style,
        style?.flex ? FILL : null,
      ]}
    >
      <View style={stacked ? undefined : FILL}>{children}</View>
      {trailing ? (
        <View style={stacked ? { alignItems: "flex-start" } : undefined}>{trailing}</View>
      ) : null}
    </View>
  );
}
