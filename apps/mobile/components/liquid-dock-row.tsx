import { useEffect, useState } from "react";
import { StyleSheet, Text, View } from "react-native";
import Animated, {
  interpolate,
  type SharedValue,
  useAnimatedProps,
  useAnimatedStyle,
  useReducedMotion,
  withSpring,
} from "react-native-reanimated";
import Svg, { Path } from "react-native-svg";
import { AppActivityIndicator } from "@/components/app-activity-indicator";
import { PressableFeedback } from "@/components/pressable-feedback";
import { SymbolView } from "@/components/symbol";
import { colors, space, type } from "@/theme";

const AnimatedPath = Animated.createAnimatedComponent(Path);

const HEIGHT = 54;
const RADIUS = HEIGHT / 2;
const GAP = 8;
/** How far the capsule's left edge travels when the back button splits off. */
const SPLIT = HEIGHT + GAP;
/** Where the neck between the two starts to thin. */
const PINCH_FROM = 24;
const PINCH_TO = SPLIT - 2;

function disc(x: number) {
  "worklet";
  return `M${x} ${RADIUS}a${RADIUS} ${RADIUS} 0 1 1 ${HEIGHT} 0a${RADIUS} ${RADIUS} 0 1 1 ${-HEIGHT} 0Z`;
}

/** The drop's outline for a capsule starting at `x`: the disc left behind, the capsule and the neck. */
function drop(x: number, width: number) {
  "worklet";
  const end = width - RADIUS;
  let path = `M${x + RADIUS} 0H${end}a${RADIUS} ${RADIUS} 0 0 1 0 ${HEIGHT}H${x + RADIUS}a${RADIUS} ${RADIUS} 0 0 1 0 ${-HEIGHT}Z`;
  if (x < 0.5) return path;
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
  primary,
}: {
  split: SharedValue<number>;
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

  const shape = useAnimatedProps(() => ({ d: drop(Math.max(0, split.value * SPLIT), width) }));
  const capsule = useAnimatedStyle(() => ({ left: Math.max(0, split.value * SPLIT) }));
  const arrow = useAnimatedStyle(() => ({
    opacity: interpolate(split.value, [0.5, 1], [0, 1], "clamp"),
  }));
  const ink = colors.onBackdropInverse;

  return (
    <View onLayout={(event) => setWidth(event.nativeEvent.layout.width)} style={{ height: HEIGHT }}>
      {width > 0 ? (
        <Svg width={width} height={HEIGHT} style={StyleSheet.absoluteFill}>
          <AnimatedPath animatedProps={shape} fill={colors.onBackdrop as string} />
        </Svg>
      ) : null}
      <Animated.View style={[{ bottom: 0, position: "absolute", right: 0, top: 0 }, capsule]}>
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
            flexDirection: "row",
            gap: space.sm,
            justifyContent: "center",
            paddingHorizontal: space.xl,
          }}
        >
          {primary.busy ? <AppActivityIndicator color={ink} /> : null}
          <Text
            numberOfLines={1}
            style={{
              color: ink,
              flexShrink: 1,
              fontSize: type.callout.fontSize,
              fontWeight: "700",
            }}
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
