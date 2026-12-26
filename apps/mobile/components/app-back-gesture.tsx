import { useRouter } from "expo-router";
import { createContext, type ReactNode, useContext, useMemo } from "react";
import { Platform, useWindowDimensions, View } from "react-native";
import { Gesture, GestureDetector } from "react-native-gesture-handler";
import { useSideInsets } from "@/lib/vertical-bar-edge";

const DockBackGestureContext = createContext<ReturnType<typeof Gesture.Pan> | null>(null);
export const useDockBackGesture = () => useContext(DockBackGestureContext);

/** H55: the dock is outside the child native stack, but still accepts a back swipe. */
export function AppBackGesture({ children }: { children: ReactNode }) {
  const router = useRouter();
  const { width, height } = useWindowDimensions();
  const side = useSideInsets();
  const gesture = useMemo(
    () =>
      Gesture.Pan()
        .enabled(Platform.OS === "ios")
        .runOnJS(true)
        .activeOffsetX(24)
        .failOffsetX(-12)
        .failOffsetY([-20, 20])
        .onTouchesDown((event, manager) => {
          const touch = event.allTouches[0];
          if (!touch) {
            manager.fail();
            return;
          }
          const dock =
            touch.x <= side.left || touch.x >= width - side.right || touch.y >= height - 110;
          if (!dock || !router.canGoBack()) manager.fail();
        })
        .onEnd((event) => {
          if (event.translationX < 64) return;
          if (router.canGoBack()) router.back();
        }),
    [router, side.left, side.right, width, height],
  );
  return (
    <DockBackGestureContext.Provider value={gesture}>
      <GestureDetector gesture={gesture}>
        <View style={{ flex: 1 }} collapsable={false}>
          {children}
        </View>
      </GestureDetector>
    </DockBackGestureContext.Provider>
  );
}
