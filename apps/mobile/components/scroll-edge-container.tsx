import { requireNativeView, requireOptionalNativeModule } from "expo";
import type { ReactNode } from "react";
import { Platform, View, type ViewProps } from "react-native";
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
    ? requireNativeView<Props>("ScrollEdgeContainer")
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
    <View {...props} style={style}>
      {children}
    </View>
  ) : (
    <NativeContainer
      {...props}
      style={style}
      title={title}
      horizontalInset={horizontalInset}
      listShown={listShown}
    />
  );
}
