import { type ReactElement, useCallback, useState } from "react";
import { type ColorValue, Platform, RefreshControl, type RefreshControlProps } from "react-native";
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

/**
 * H55: the refresh control of a page. Only the person's own pull spins it; a read the page starts
 * by itself stays quiet. `read` reports its own failure.
 */
export function usePullRefresh(
  read: () => unknown,
  tint: ColorValue = colors.secondaryLabel,
  /** What a transparent bar covers of a page that starts below it by itself. */
  top?: number,
): ReactElement<RefreshControlProps> {
  const [refreshing, setRefreshing] = useState(false);
  const onRefresh = useCallback(() => {
    setRefreshing(true);
    void Promise.resolve(read()).finally(() => setRefreshing(false));
  }, [read]);
  return (
    <AppRefreshControl
      progressViewOffset={top}
      refreshing={refreshing}
      tintColor={String(tint)}
      onRefresh={onRefresh}
    />
  );
}
