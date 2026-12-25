import Animated, { useAnimatedStyle } from "react-native-reanimated";
import { SymbolView, type SymbolViewProps } from "@/components/symbol";
import { useDrift } from "@/components/use-drift";
import { colors } from "@/theme";

export function DriftingSymbol({
  name,
  top,
  size = 210,
  tint = colors.onBackdropSymbol,
}: {
  name: SymbolViewProps["name"];
  top: number;
  size?: number;
  tint?: SymbolViewProps["tintColor"];
}) {
  const drift = useDrift();
  const motion = useAnimatedStyle(() => ({
    transform: [
      { translateX: drift.value * 14 },
      { translateY: drift.value * 18 },
      { rotate: `${drift.value * 4 - 14}deg` },
      { scale: 1 + drift.value * 0.03 },
    ],
  }));
  return (
    <Animated.View pointerEvents="none" style={[{ position: "absolute", right: -36, top }, motion]}>
      <SymbolView accessible={false} name={name} size={size} tintColor={tint} />
    </Animated.View>
  );
}
