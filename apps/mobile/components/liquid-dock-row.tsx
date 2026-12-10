import { useEffect } from "react";
import { Text, View } from "react-native";
import Animated, {
  interpolate,
  type SharedValue,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withSpring,
} from "react-native-reanimated";
import { AppActivityIndicator } from "@/components/app-activity-indicator";
import { PressableFeedback } from "@/components/pressable-feedback";
import { SymbolView } from "@/components/symbol";
import { colors, space, type } from "@/theme";

const HEIGHT = 54;
const RADIUS = HEIGHT / 2;
const GAP = 8;
/** How far the capsule's left edge travels when the back button splits off. */
const SPLIT = HEIGHT + GAP;
/** Width of the quieter second answer, between back and the main one. */
const ASIDE = 104;
/**
 * H4: "back" and the answer as one drop of liquid. The back button pinches off the capsule's left
 * end and flows back into it. `split` belongs to the screen, so the motion carries across steps.
 */
export function LiquidDockRow({
  split,
  back,
  secondary,
  primary,
}: {
  split: SharedValue<number>;
  secondary?: { label: string; onPress: () => void; disabled?: boolean };
  back?: { label: string; onPress: () => void };
  primary: { label: string; onPress: () => void; disabled?: boolean; busy?: boolean };
}) {
  const reducedMotion = useReducedMotion();
  const apart = Boolean(back);

  useEffect(() => {
    const target = apart ? 1 : 0;
    split.value = reducedMotion ? target : withSpring(target, { dampingRatio: 0.8, duration: 650 });
  }, [apart, reducedMotion, split]);
  // A row can outlive its step, so the second answer follows its prop instead of its first render.
  const aside = useSharedValue(secondary ? 1 : 0);
  const hasSecond = Boolean(secondary);
  useEffect(() => {
    aside.value = reducedMotion
      ? Number(hasSecond)
      : withSpring(Number(hasSecond), { duration: 450 });
  }, [aside, hasSecond, reducedMotion]);

  const start = () => {
    "worklet";
    return (
      Math.max(0, Math.min(1, split.value)) * SPLIT +
      Math.max(0, Math.min(1, aside.value)) * (ASIDE + GAP)
    );
  };
  const restSecond = apart ? SPLIT : 0;
  // Keep the touch target and its label centred in the moving capsule, including
  // while the back or secondary button separates from it.
  const primaryPosition = useAnimatedStyle(() => ({
    left: start(),
  }));
  const backBackground = useAnimatedStyle(() => ({
    opacity: interpolate(split.value, [0, 0.15], [0, 1], "clamp"),
  }));
  const bridge = useAnimatedStyle(() => ({
    opacity: interpolate(split.value, [0, 0.3, 0.95], [0, 1, 0], "clamp"),
    transform: [{ scaleY: interpolate(split.value, [0, 1], [1, 0], "clamp") }],
  }));
  const second = useAnimatedStyle(() => ({
    opacity: aside.value,
    transform: [{ translateX: Math.max(0, split.value * SPLIT) - restSecond }],
  }));
  const arrow = useAnimatedStyle(() => ({
    opacity: interpolate(split.value, [0.5, 1], [0, 1], "clamp"),
  }));
  const ink = colors.onBackdropInverse;

  return (
    <View style={{ height: HEIGHT }}>
      <Animated.View
        pointerEvents="none"
        style={[
          {
            position: "absolute",
            left: 0,
            top: 0,
            width: HEIGHT,
            height: HEIGHT,
            borderRadius: RADIUS,
            backgroundColor: colors.onBackdrop,
          },
          backBackground,
        ]}
      />
      <Animated.View
        pointerEvents="none"
        style={[
          {
            position: "absolute",
            left: RADIUS,
            top: 0,
            width: SPLIT,
            height: HEIGHT,
            backgroundColor: colors.onBackdrop,
          },
          bridge,
        ]}
      />
      {secondary ? (
        <View style={{ left: restSecond, position: "absolute", top: 0, width: ASIDE }}>
          <Animated.View style={second}>
            <PressableFeedback
              accessibilityLabel={secondary.label}
              accessibilityRole="button"
              disabled={secondary.disabled}
              feedback="opacity"
              haptic="light"
              onPress={secondary.onPress}
              style={{
                alignItems: "center",
                backgroundColor: colors.onBackdropCard,
                borderRadius: RADIUS,
                height: HEIGHT,
                justifyContent: "center",
                paddingHorizontal: space.sm,
              }}
            >
              <Text
                adjustsFontSizeToFit
                numberOfLines={1}
                style={{
                  color: colors.onBackdrop,
                  fontSize: type.subhead.fontSize,
                  fontWeight: "600",
                }}
              >
                {secondary.label}
              </Text>
            </PressableFeedback>
          </Animated.View>
        </View>
      ) : null}
      <Animated.View
        style={[
          {
            height: HEIGHT,
            position: "absolute",
            top: 0,
            right: 0,
            left: (apart ? SPLIT : 0) + (secondary ? ASIDE + GAP : 0),
          },
          primaryPosition,
        ]}
      >
        <PressableFeedback
          accessibilityLabel={primary.label}
          accessibilityRole="button"
          accessibilityState={{ busy: primary.busy }}
          disabled={primary.disabled || primary.busy}
          feedback="opacity"
          haptic="light"
          onPress={primary.onPress}
          style={{
            alignItems: "center",
            backgroundColor: colors.onBackdrop,
            borderRadius: RADIUS,
            flex: 1,
            justifyContent: "center",
            paddingHorizontal: space.xl,
          }}
        >
          {primary.busy ? (
            <View style={{ left: space.xl, position: "absolute" }}>
              <AppActivityIndicator color={ink} />
            </View>
          ) : null}
          <Text
            adjustsFontSizeToFit
            numberOfLines={1}
            style={{ color: ink, fontSize: type.callout.fontSize, fontWeight: "700" }}
          >
            {primary.label}
          </Text>
        </PressableFeedback>
      </Animated.View>
      {back ? (
        <Animated.View style={[{ left: 0, position: "absolute", top: 0 }, arrow]}>
          <PressableFeedback
            accessibilityLabel={back.label}
            accessibilityRole="button"
            feedback="opacity"
            haptic="light"
            onPress={back.onPress}
            style={{
              alignItems: "center",
              height: HEIGHT,
              justifyContent: "center",
              width: HEIGHT,
            }}
          >
            <SymbolView accessible={false} name="chevron.left" size={19} tintColor={ink} />
          </PressableFeedback>
        </Animated.View>
      ) : null}
    </View>
  );
}
