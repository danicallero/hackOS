import type { ReactNode } from "react";
import { GestureDetector, type NativeGesture } from "react-native-gesture-handler";

/** #626: registers the list's scroll, so an activating scroll cancels a row's swipe. */
export function ScrollGestureBoundary({
  enabled,
  gesture,
  children,
}: {
  enabled: boolean;
  gesture: NativeGesture;
  children: ReactNode;
}) {
  if (!enabled) return <>{children}</>;
  return <GestureDetector gesture={gesture}>{children}</GestureDetector>;
}
