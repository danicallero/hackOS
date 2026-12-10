import { useEffect, useState } from "react";
import { StyleSheet, Text, View } from "react-native";
import Animated, {
  interpolate,
  type SharedValue,
  useAnimatedProps,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withSpring,
} from "react-native-reanimated";
import Svg, { Path, Text as SvgText } from "react-native-svg";
import { AppActivityIndicator } from "@/components/app-activity-indicator";
import { PressableFeedback } from "@/components/pressable-feedback";
import { SymbolView } from "@/components/symbol";
import { colors, space, type } from "@/theme";

const AnimatedPath = Animated.createAnimatedComponent(Path);
const AnimatedSvgText = Animated.createAnimatedComponent(SvgText);

const HEIGHT = 54;
const RADIUS = HEIGHT / 2;
const GAP = 8;
/** How far the capsule's left edge travels when the back button splits off. */
const SPLIT = HEIGHT + GAP;
/** Width of the quieter second answer, between back and the main one. */
const ASIDE = 104;
/** Where the neck between the two starts to thin. */
const PINCH_FROM = 24;
const PINCH_TO = SPLIT - 2;

function disc(x: number) {
  "worklet";
  return `M${x} ${RADIUS}a${RADIUS} ${RADIUS} 0 1 1 ${HEIGHT} 0a${RADIUS} ${RADIUS} 0 1 1 ${-HEIGHT} 0Z`;
}

/** The drop's outline for a capsule starting at `x`: the disc left behind, the capsule and the neck. */
function drop(x: number, width: number, apart: number) {
  "worklet";
  const end = width - RADIUS;
  let path = `M${x + RADIUS} 0H${end}a${RADIUS} ${RADIUS} 0 0 1 0 ${HEIGHT}H${x + RADIUS}a${RADIUS} ${RADIUS} 0 0 1 0 ${-HEIGHT}Z`;
  if (apart < 0.01) return path;
  path += disc(0);
  const pinch = Math.max(0, (x - PINCH_FROM) / (PINCH_TO - PINCH_FROM));
  if (pinch >= 1) return path;
  const middle = (HEIGHT + x) / 2;
  const waist = HEIGHT * pinch;
  return `${path}M${RADIUS} 0Q${middle} ${waist} ${x + RADIUS} 0V${HEIGHT}Q${middle} ${HEIGHT - waist} ${RADIUS} ${HEIGHT}Z`;
}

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
  const [width, setWidth] = useState(0);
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
  const shape = useAnimatedProps(() => ({ d: drop(start(), width, split.value) }));
  const labelPosition = useAnimatedProps(() => ({ x: (width + start()) / 2 }));
  const restSecond = apart ? SPLIT : 0;
  // Keep the touch target and its label centred in the moving capsule, including
  // while the back or secondary button separates from it.
  const primaryPosition = useAnimatedStyle(() => ({
    left: start(),
    width: Math.max(0, width - start()),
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
    <View onLayout={(event) => setWidth(event.nativeEvent.layout.width)} style={{ height: HEIGHT }}>
      {width > 0 ? (
        <Svg pointerEvents="none" width={width} height={HEIGHT} style={StyleSheet.absoluteFill}>
          <AnimatedPath animatedProps={shape} fill={colors.onBackdrop as string} />
          <AnimatedSvgText
            animatedProps={labelPosition}
            x={(width + (apart ? SPLIT : 0) + (secondary ? ASIDE + GAP : 0)) / 2}
            y={RADIUS}
            alignmentBaseline="central"
            textAnchor="middle"
            fill={ink as string}
            fontSize={type.callout.fontSize}
            fontWeight="700"
          >
            {primary.label}
          </AnimatedSvgText>
        </Svg>
      ) : null}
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
      <Animated.View style={[{ height: HEIGHT, position: "absolute", top: 0 }, primaryPosition]}>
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
