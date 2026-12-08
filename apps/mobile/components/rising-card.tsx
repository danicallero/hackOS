import { StatusBar } from "expo-status-bar";
import { createContext, type ReactElement, type ReactNode, useContext, useEffect } from "react";
import { StyleSheet, useWindowDimensions } from "react-native";
import { Gesture, GestureDetector, GestureHandlerRootView } from "react-native-gesture-handler";
import Animated, {
  Easing,
  interpolate,
  runOnJS,
  useAnimatedStyle,
  useSharedValue,
  withSpring,
  withTiming,
} from "react-native-reanimated";
import { colors, radius } from "@/theme";

const DragContext = createContext<ReturnType<typeof Gesture.Pan> | null>(null);

/** Whatever it wraps pulls the card it sits in down. */
export function CardDragArea({ children }: { children: ReactElement }) {
  const gesture = useContext(DragContext);
  return gesture ? <GestureDetector gesture={gesture}>{children}</GestureDetector> : children;
}

/**
 * H59: a card that springs up over the whole screen, status bar included. Drawn here because
 * UIKit's own sheets always stop short of the top.
 */
export function RisingCard({
  children,
  closing,
  onClosed,
  onDismiss,
}: {
  children: ReactNode;
  closing: boolean;
  onClosed: () => void;
  onDismiss: () => void;
}) {
  const { height } = useWindowDimensions();
  const offset = useSharedValue(height);

  useEffect(() => {
    if (!closing) {
      offset.value = withSpring(0, { dampingRatio: 0.88, duration: 520 });
      return;
    }
    offset.value = withTiming(
      height,
      { duration: 260, easing: Easing.in(Easing.cubic) },
      (finished) => {
        if (finished) runOnJS(onClosed)();
      },
    );
  }, [closing, height, offset, onClosed]);

  const drag = Gesture.Pan()
    .activeOffsetY(8)
    .onUpdate(({ translationY }) => {
      offset.value = Math.max(0, translationY);
    })
    .onEnd(({ translationY, velocityY }) => {
      if (translationY > 140 || velocityY > 800) runOnJS(onDismiss)();
      else offset.value = withSpring(0, { dampingRatio: 0.88, duration: 360 });
    });

  const card = useAnimatedStyle(() => ({ transform: [{ translateY: offset.value }] }));
  const scrim = useAnimatedStyle(() => ({
    opacity: interpolate(offset.value, [0, height], [0.25, 0], "clamp"),
  }));

  return (
    <GestureHandlerRootView style={{ flex: 1 }}>
      <StatusBar style="light" />
      <Animated.View
        pointerEvents="none"
        style={[StyleSheet.absoluteFill, { backgroundColor: colors.scrim }, scrim]}
      />
      <DragContext.Provider value={drag}>
        <Animated.View
          style={[
            {
              borderCurve: "continuous",
              borderTopLeftRadius: radius.screen,
              borderTopRightRadius: radius.screen,
              flex: 1,
              overflow: "hidden",
            },
            card,
          ]}
        >
          {children}
        </Animated.View>
      </DragContext.Provider>
    </GestureHandlerRootView>
  );
}
