import { Platform, RefreshControl, type RefreshControlProps } from "react-native";
import { colors } from "@/theme";

/** H55, H59: Android's stock disc is Material green-on-white with a shadow. */
export function AppRefreshControl(props: RefreshControlProps) {
  if (Platform.OS !== "android")
    return <RefreshControl tintColor={String(colors.secondaryLabel)} {...props} />;
  return (
    <RefreshControl
      colors={[String(colors.secondaryLabel)]}
      progressBackgroundColor={String(colors.elevatedSurface)}
      {...props}
    />
  );
}
