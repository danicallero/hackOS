import { Platform } from "react-native";
import type { NativeGesture } from "react-native-gesture-handler";
import type { SwipeableProps } from "react-native-gesture-handler/ReanimatedSwipeable";

// Past the sideways drift of a vertical scroll, so Android's scroll activates first.
const ANDROID_DRAG_OFFSET = 48;

/**
 * #626: how a swipeable row shares touches with the list around it. On Android the two must
 * compete: run simultaneously, a fast scroll that drifts sideways also drags the row. iOS needs
 * the list's gesture to run alongside.
 */
export function swipeGestureProps(
  scrollGesture?: NativeGesture,
): Pick<SwipeableProps, "dragOffsetFromLeft" | "dragOffsetFromRight" | "simultaneousWith"> {
  if (Platform.OS === "android") {
    return { dragOffsetFromLeft: ANDROID_DRAG_OFFSET, dragOffsetFromRight: -ANDROID_DRAG_OFFSET };
  }
  return { simultaneousWith: scrollGesture as SwipeableProps["simultaneousWith"] };
}
