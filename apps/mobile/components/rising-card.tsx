import { StatusBar } from "expo-status-bar";
import { createContext, type ReactElement, type ReactNode, useContext, useEffect } from "react";
import { StyleSheet, useWindowDimensions, View } from "react-native";
import { Gesture, GestureDetector, GestureHandlerRootView } from "react-native-gesture-handler";
import Animated, {
  interpolate,
  runOnJS,
  useAnimatedStyle,
  useSharedValue,
  withSpring,
} from "react-native-reanimated";
import { rubberBand, shouldDismissCard } from "@/lib/card-dismiss";
import { useSideInsets } from "@/lib/vertical-bar-edge";
import { colors, radius } from "@/theme";

const SETTLE = { dampingRatio: 0.88, duration: 420 };
const STRETCH_LIMIT = 80;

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
  const side = useSideInsets();
  const offset = useSharedValue(height);
  const grabbedAt = useSharedValue(0);
  const releaseVelocity = useSharedValue(0);

  useEffect(() => {
    if (!closing) {
      offset.value = withSpring(0, { dampingRatio: 0.88, duration: 520 });
      return;
    }
    // The spring starts at the finger's speed, so a flick carries on without a stall.
    offset.value = withSpring(
      height,
      { dampingRatio: 1, duration: 380, overshootClamping: true, velocity: releaseVelocity.value },
      (finished) => {
        if (finished) runOnJS(onClosed)();
      },
    );
  }, [closing, height, offset, onClosed, releaseVelocity]);

  const drag = Gesture.Pan()
    .activeOffsetY([-8, 8])
    .onStart(() => {
      grabbedAt.value = offset.value;
    })
    .onUpdate(({ translationY }) => {
      const next = grabbedAt.value + translationY;
      offset.value = next < 0 ? -rubberBand(-next, STRETCH_LIMIT) : next;
    })
    .onEnd(({ velocityY }) => {
      if (shouldDismissCard(offset.value, velocityY, height)) {
        releaseVelocity.value = velocityY;
        runOnJS(onDismiss)();
      } else {
        offset.value = withSpring(0, { ...SETTLE, velocity: velocityY });
      }
    });

  // Pulled up, the card grows instead of lifting off the bottom edge.
  const card = useAnimatedStyle(() => ({
    marginTop: Math.min(0, offset.value),
    transform: [{ translateY: Math.max(0, offset.value) }],
  }));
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
          {/* Content clears the system's side column on a folded Duo. */}
          <View style={{ flex: 1, paddingLeft: side.left, paddingRight: side.right }}>
            {children}
          </View>
        </Animated.View>
      </DragContext.Provider>
    </GestureHandlerRootView>
  );
}
