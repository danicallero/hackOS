import { type ReactNode, useEffect, useRef, useState } from "react";
import { StyleSheet, View, type ViewStyle } from "react-native";
import Animated, {
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withTiming,
} from "react-native-reanimated";

const DURATION = 380;

/**
 * Draws `render(value)` and, when the value changes, fades the new drawing in over the old one,
 * so a colour or symbol that follows a choice eases instead of jumping.
 */
export function CrossFade({
  value,
  render,
  style,
}: {
  value: string | null;
  render: (value: string | null) => ReactNode;
  style?: ViewStyle;
}) {
  const [layers, setLayers] = useState<{
    current: string | null;
    previous: string | null | undefined;
  }>({ current: value, previous: undefined });
  const reduceMotion = useReducedMotion();
  const opacity = useSharedValue(1);
  const clear = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    if (value === layers.current) return;
    setLayers({ current: value, previous: layers.current });
    opacity.value = 0;
    opacity.value = withTiming(1, { duration: reduceMotion ? 0 : DURATION });
    if (clear.current) clearTimeout(clear.current);
    clear.current = setTimeout(
      () => setLayers((state) => ({ ...state, previous: undefined })),
      DURATION + 40,
    );
  }, [layers.current, opacity, reduceMotion, value]);

  useEffect(
    () => () => {
      if (clear.current) clearTimeout(clear.current);
    },
    [],
  );

  const fade = useAnimatedStyle(() => ({ opacity: opacity.value }));
  return (
    <View style={style}>
      {layers.previous === undefined ? null : (
        <View pointerEvents="none" style={StyleSheet.absoluteFill}>
          {render(layers.previous)}
        </View>
      )}
      <Animated.View style={[StyleSheet.absoluteFill, fade]}>
        {render(layers.current)}
      </Animated.View>
    </View>
  );
}
