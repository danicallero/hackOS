import { requireNativeView, requireOptionalNativeModule } from "expo";
import { Platform, View, type ViewProps } from "react-native";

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

export function ScrollEdgeContainer({
  children,
  title,
  horizontalInset,
  listShown,
  ...props
}: Props) {
  return NativeContainer === View ? (
    <View {...props}>{children}</View>
  ) : (
    <NativeContainer
      {...props}
      title={title}
      horizontalInset={horizontalInset}
      listShown={listShown}
    />
  );
}
