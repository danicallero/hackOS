import { requireNativeView, requireOptionalNativeModule } from "expo";
import type { ComponentType } from "react";
import { Platform, View, type ViewProps, type ViewStyle } from "react-native";
import { zIndex } from "@/theme/tokens";

const NativeLargeTitleMargin: ComponentType<ViewProps> | null =
  Platform.OS === "ios" && requireOptionalNativeModule("LargeTitleMargin")
    ? requireNativeView<ViewProps>("LargeTitleMargin")
    : null;

export type TitleColumn = Pick<ViewStyle, "alignSelf" | "maxWidth" | "paddingHorizontal" | "width">;

/**
 * H55: starts a page's native large title on the line of its rows. `column` is the style the rows
 * take in their scroll view. The z-index mounts it after the scroll view, which has to stay the
 * screen's first native child or the title stops collapsing.
 */
export function LargeTitleMargin({ column }: { column: TitleColumn }) {
  if (!NativeLargeTitleMargin) return null;
  return (
    <NativeLargeTitleMargin
      pointerEvents="none"
      style={{ height: 0, left: 0, position: "absolute", right: 0, top: 0, zIndex: zIndex.raised }}
    >
      <View style={column}>
        <View collapsable={false} testID="large-title-column" />
      </View>
    </NativeLargeTitleMargin>
  );
}
