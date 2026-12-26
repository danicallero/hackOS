import { Platform } from "react-native";

/** Below the status bar: UIKit's navigation bar, and Material's app bar, which is taller. */
export function nativeBarHeight(): number {
  return Platform.OS === "android" ? 56 : 44;
}
