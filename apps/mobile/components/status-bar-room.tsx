import type { ReactNode } from "react";
import { Platform, useWindowDimensions } from "react-native";
import {
  initialWindowMetrics,
  SafeAreaInsetsContext,
  useSafeAreaInsets,
} from "react-native-safe-area-context";

/**
 * H55: `ProfilePage` hides Android's status bar under an open photo and the top inset drops to 0
 * with it. The page keeps the bar's room, so nothing on it moves. The photo opens only in portrait.
 */
export function StatusBarRoom({ children }: { children: ReactNode }) {
  const insets = useSafeAreaInsets();
  const { width, height } = useWindowDimensions();
  const room =
    Platform.OS === "android" && height > width ? (initialWindowMetrics?.insets.top ?? 0) : 0;
  return (
    <SafeAreaInsetsContext.Provider value={{ ...insets, top: Math.max(insets.top, room) }}>
      {children}
    </SafeAreaInsetsContext.Provider>
  );
}
