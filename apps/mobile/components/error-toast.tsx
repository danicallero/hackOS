import { useEffect, useState } from "react";
import { AccessibilityInfo, Text, useWindowDimensions, View } from "react-native";
import { Gesture, GestureDetector } from "react-native-gesture-handler";
import Reanimated, {
  Easing,
  interpolate,
  runOnJS,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withSpring,
  withTiming,
} from "react-native-reanimated";
import { GlassView } from "@/components/glass-view";
import { PressableFeedback } from "@/components/pressable-feedback";
import { SymbolView } from "@/components/symbol";
import { useLocale } from "@/lib/i18n";
import { colors, isAccessibilityTextSize, radius, space, type } from "@/theme";
import { zIndex } from "@/theme/tokens";

const VISIBLE_MS = 5000;
// Long enough to read the failure and reach the action.
const VISIBLE_WITH_ACTION_MS = 8000;
// A flick or a drag past this many points sends it away.
const DISMISS_DISTANCE = 24;
const DISMISS_VELOCITY = -400;

export interface FormError {
  message: string;
  onRetry?: () => void;
}

export function ErrorToast({
  error,
  onDismiss,
  top,
  testID,
}: {
  error: FormError;
  onDismiss: () => void;
  top: number;
  testID?: string;
}) {
  const reducedMotion = useReducedMotion();
  const stacked = isAccessibilityTextSize(useWindowDimensions().fontScale);
  const { t } = useLocale();
  const [held, setHeld] = useState(false);
  const entrance = useSharedValue(0);
  const drag = useSharedValue(0);
  // A native pan, so it wins over a scroll view underneath; the press still takes a tap.
  const swipe = Gesture.Pan()
    .activeOffsetY([-6, 6])
    .onBegin(() => runOnJS(setHeld)(true))
    .onUpdate(({ translationY }) => {
      drag.value = translationY < 0 ? translationY : translationY / 6;
    })
    .onEnd(({ translationY, velocityY }) => {
      if (translationY < -DISMISS_DISTANCE || velocityY < DISMISS_VELOCITY) {
        drag.value = withTiming(
          -(top + 120),
          { duration: 180, easing: Easing.in(Easing.quad) },
          (finished) => {
            if (finished) runOnJS(onDismiss)();
          },
        );
      } else {
        drag.value = withSpring(0);
      }
    })
    .onFinalize(() => runOnJS(setHeld)(false));
  // biome-ignore lint/correctness/useExhaustiveDependencies: each new error enters again
  useEffect(() => {
    drag.value = 0;
    entrance.value = reducedMotion ? 1 : withSpring(1, { damping: 11, mass: 0.9, stiffness: 180 });
  }, [error, drag, entrance, reducedMotion]);
  useEffect(() => {
    AccessibilityInfo.announceForAccessibility(error.message);
  }, [error]);
  useEffect(() => {
    if (held) return;
    const timeout = setTimeout(onDismiss, error.onRetry ? VISIBLE_WITH_ACTION_MS : VISIBLE_MS);
    return () => clearTimeout(timeout);
  }, [error, held, onDismiss]);
  // The spring overshoots 1, which tips the toast the other way before it settles.
  const motionStyle = useAnimatedStyle(() => ({
    opacity: interpolate(entrance.value, [0, 0.4], [0, 1], "clamp"),
    transform: [
      { translateY: interpolate(entrance.value, [0, 1], [-24, 0]) + drag.value },
      { scale: interpolate(entrance.value, [0, 1], [0.85, 1]) },
      { rotate: `${interpolate(entrance.value, [0, 1], [-4, 0])}deg` },
    ],
  }));
  return (
    <GestureDetector gesture={swipe}>
      <Reanimated.View
        onTouchStart={() => setHeld(true)}
        onTouchEnd={() => setHeld(false)}
        onTouchCancel={() => setHeld(false)}
        style={[
          {
            alignItems: "center",
            left: space.lg,
            position: "absolute",
            right: space.lg,
            top,
            zIndex: zIndex.overlay,
          },
          motionStyle,
        ]}
      >
        <GlassView
          isInteractive
          tintColor={colors.destructiveGlassTint}
          style={{ borderCurve: "continuous", borderRadius: radius.full }}
        >
          <PressableFeedback
            accessibilityRole="alert"
            testID={testID}
            feedback="opacity"
            onPress={onDismiss}
            style={{
              alignItems: "center",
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
            <View
              style={
                stacked
                  ? { alignItems: "flex-start", flexShrink: 1, gap: space.xs }
                  : { alignItems: "center", flexDirection: "row", flexShrink: 1, gap: space.md }
              }
            >
              <Text style={{ ...type.subhead, color: colors.onBackdrop, flexShrink: 1 }}>
                {error.message}
              </Text>
              {error.onRetry ? (
                <PressableFeedback
                  accessibilityRole="button"
                  feedback="opacity"
                  hitSlop={8}
                  onPress={() => {
                    onDismiss();
                    error.onRetry?.();
                  }}
                >
                  <Text style={{ ...type.subhead, color: colors.onBackdrop, fontWeight: "700" }}>
                    {t("retry")}
                  </Text>
                </PressableFeedback>
              ) : null}
            </View>
          </PressableFeedback>
        </GlassView>
      </Reanimated.View>
    </GestureDetector>
  );
}
