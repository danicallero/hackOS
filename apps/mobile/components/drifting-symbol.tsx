import Animated, { useAnimatedStyle } from "react-native-reanimated";
import { useDrift } from "@/components/auth-backdrop";
import { SymbolView, type SymbolViewProps } from "@/components/symbol";
import { colors } from "@/theme";

/** The large faint figure of a washed screen, drifting like the signed-out mark. */
export function DriftingSymbol({ name, top }: { name: SymbolViewProps["name"]; top: number }) {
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
      <SymbolView accessible={false} name={name} size={210} tintColor={colors.onBackdropCard} />
    </Animated.View>
  );
}
