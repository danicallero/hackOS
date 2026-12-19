import { StatusBar } from "expo-status-bar";
import { createContext, type ReactElement, type ReactNode, useContext, useEffect } from "react";
import { StyleSheet, useWindowDimensions } from "react-native";
import { Gesture, GestureDetector, GestureHandlerRootView } from "react-native-gesture-handler";
import Animated, {
  interpolate,
  runOnJS,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withSpring,
  withTiming,
} from "react-native-reanimated";
import { rubberBand, shouldDismissCard } from "@/lib/card-dismiss";
import { colors, motion, radius } from "@/theme";

const SETTLE = { dampingRatio: 0.88, duration: 420 };
const STRETCH_LIMIT = 80;
const CORNER_RISE = 96;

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
  frameInsets = { left: 0, right: 0 },
  onClosed,
  onDismiss,
}: {
  children: ReactNode;
  closing: boolean;
  /** Insets from a vertical book crease; the card stays on one page while spanning other poses. */
  frameInsets?: { left: number; right: number };
  onClosed: () => void;
  onDismiss: () => void;
}) {
  const { height } = useWindowDimensions();
  const reduceMotion = useReducedMotion();
  const offset = useSharedValue(height);
  const grabbedAt = useSharedValue(0);
  const releaseVelocity = useSharedValue(0);
  const frameLeft = useSharedValue(frameInsets.left);
  const frameRight = useSharedValue(frameInsets.right);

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

  useEffect(() => {
    const transition = (value: number) =>
      reduceMotion ? value : withTiming(value, { duration: motion.duration.base });
    frameLeft.value = transition(frameInsets.left);
    frameRight.value = transition(frameInsets.right);
  }, [frameInsets.left, frameInsets.right, frameLeft, frameRight, reduceMotion]);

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
      }
      // A dismissal that asks first (unsaved input) leaves the card where the finger let go: it
      // settles back, and a confirmed close takes over with its own spring.
      offset.value = withSpring(0, { ...SETTLE, velocity: velocityY });
    });

  // Pulled up, the card grows instead of lifting off the bottom edge.
  const card = useAnimatedStyle(() => ({
    marginTop: Math.min(0, offset.value),
    transform: [{ translateY: Math.max(0, offset.value) }],
  }));
  // At rest the card covers the display, whose own corners already clip it: a radius of ours
  // would show the page through the cut-out. It rounds only while the card is rising.
  const corners = useAnimatedStyle(() => {
    const rounded = interpolate(offset.value, [0, CORNER_RISE], [0, radius.screen], "clamp");
    return { borderTopLeftRadius: rounded, borderTopRightRadius: rounded };
  });
  const frame = useAnimatedStyle(() => ({
    marginLeft: frameLeft.value,
    marginRight: frameRight.value,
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
              flex: 1,
              overflow: "hidden",
            },
            corners,
            card,
            frame,
          ]}
        >
          {children}
        </Animated.View>
      </DragContext.Provider>
    </GestureHandlerRootView>
  );
}
