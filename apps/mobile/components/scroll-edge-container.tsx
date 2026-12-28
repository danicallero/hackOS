import { requireNativeView, requireOptionalNativeModule } from "expo";
import type { ReactNode } from "react";
import { type ColorValue, Platform, View, type ViewProps } from "react-native";
import { colors } from "@/theme";
import { zIndex } from "@/theme/tokens";

/** H45: extend UIKit's own edge effect behind a pinned section header. */
type Props = ViewProps & {
  title: string;
  horizontalInset: number;
  /** UIKit never extends the edge behind a date pinned while its list is transparent (#1989). */
  listShown: boolean;
};

const NativeContainer =
  Platform.OS === "ios" && requireOptionalNativeModule("ScrollEdgeContainer")
    ? requireNativeView<Props & { ground: ColorValue }>("ScrollEdgeContainer")
    : View;

/**
 * UIKit pins these dates by itself. React Native's own sticky header keeps an old offset when the list's
 * inset shrinks, and drew the date over the first card until the next scroll (#2018).
 */
function UnmovedHeader({ children }: { children: ReactNode }) {
  return <View style={{ zIndex: zIndex.raised }}>{children}</View>;
}

export const PinnedDateHeader = NativeContainer === View ? undefined : UnmovedHeader;

export function ScrollEdgeContainer({
  children,
  title,
  horizontalInset,
  listShown,
  style,
  ...props
}: Props) {
  return NativeContainer === View ? (
    <View {...props} style={[style, { backgroundColor: colors.background }]}>
      {children}
    </View>
  ) : (
    <NativeContainer
      {...props}
      style={style}
      ground={colors.background}
      title={title}
      horizontalInset={horizontalInset}
      listShown={listShown}
    />
  );
}
