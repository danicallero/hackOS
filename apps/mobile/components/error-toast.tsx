import { useEffect, useMemo, useState } from "react";
import { AccessibilityInfo, Animated, PanResponder, Text } from "react-native";
import { useReducedMotion } from "react-native-reanimated";
import { PressableFeedback } from "@/components/pressable-feedback";
import { SymbolView } from "@/components/symbol";
import { colors, radius, space, type } from "@/theme";

const VISIBLE_MS = 5000;

/** A failure to put right: it announces itself, covers the header and leaves on its own. */
export interface FormError {
  message: string;
}

export function ErrorToast({
  error,
  onDismiss,
  top,
  testID,
}: {
  /** A new object restarts the countdown, also for the same message. */
  error: FormError;
  onDismiss: () => void;
  top: number;
  testID?: string;
}) {
  const reducedMotion = useReducedMotion();
  const [entrance] = useState(() => new Animated.Value(0));
  const [drag] = useState(() => new Animated.Value(0));
  const swipe = useMemo(
    () =>
      PanResponder.create({
        // Taken from the press only once the finger moves, so a tap still dismisses.
        onMoveShouldSetPanResponderCapture: (_, { dy }) => Math.abs(dy) > 4,
        onPanResponderMove: (_, { dy }) => drag.setValue(dy < 0 ? dy : dy / 6),
        onPanResponderRelease: (_, { dy, vy }) => {
          if (dy < -24 || vy < -0.4) {
            Animated.timing(drag, {
              duration: 160,
              toValue: -(top + 120),
              useNativeDriver: true,
            }).start(onDismiss);
          } else {
            Animated.spring(drag, { toValue: 0, useNativeDriver: true }).start();
          }
        },
        onPanResponderTerminate: () => drag.setValue(0),
      }),
    [drag, onDismiss, top],
  );
  // biome-ignore lint/correctness/useExhaustiveDependencies: each new error enters again
  useEffect(() => {
    drag.setValue(0);
    entrance.setValue(reducedMotion ? 1 : 0);
    if (reducedMotion) return;
    Animated.spring(entrance, {
      damping: 11,
      mass: 0.9,
      stiffness: 180,
      toValue: 1,
      useNativeDriver: true,
    }).start();
  }, [error, drag, entrance, reducedMotion]);
  useEffect(() => {
    AccessibilityInfo.announceForAccessibility(error.message);
    const timeout = setTimeout(onDismiss, VISIBLE_MS);
    return () => clearTimeout(timeout);
  }, [error, onDismiss]);
  return (
    // The spring overshoots 1, which tips the toast the other way before it settles.
    <Animated.View
      {...swipe.panHandlers}
      pointerEvents="box-none"
      style={{
        left: space.lg,
        opacity: entrance.interpolate({
          inputRange: [0, 0.4],
          outputRange: [0, 1],
          extrapolate: "clamp",
        }),
        position: "absolute",
        right: space.lg,
        top,
        transform: [
          { translateY: entrance.interpolate({ inputRange: [0, 1], outputRange: [-24, 0] }) },
          { translateY: drag },
          { scale: entrance.interpolate({ inputRange: [0, 1], outputRange: [0.85, 1] }) },
          { rotate: entrance.interpolate({ inputRange: [0, 1], outputRange: ["-4deg", "0deg"] }) },
        ],
        zIndex: 20,
      }}
    >
      <PressableFeedback
        accessibilityRole="alert"
        testID={testID}
        feedback="opacity"
        onPress={onDismiss}
        style={{
          alignItems: "center",
          alignSelf: "center",
          backgroundColor: colors.destructiveFill,
          borderRadius: radius.full,
          flexDirection: "row",
          gap: space.md,
          minHeight: 56,
          paddingHorizontal: space.xl,
          paddingVertical: space.md,
        }}
      >
        <SymbolView
          accessible={false}
          name="exclamationmark.triangle.fill"
          size={20}
          tintColor={colors.onBackdrop}
        />
        <Text style={{ ...type.subhead, color: colors.onBackdrop, flexShrink: 1 }}>
          {error.message}
        </Text>
      </PressableFeedback>
    </Animated.View>
  );
}
