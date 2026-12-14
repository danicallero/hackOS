import { Image } from "expo-image";
import { useEffect, useMemo } from "react";
import { View } from "react-native";
import Animated, {
  Easing,
  useAnimatedProps,
  useReducedMotion,
  useSharedValue,
  withDelay,
  withTiming,
} from "react-native-reanimated";
import Svg, { Path } from "react-native-svg";
import { QR_BADGE_SHARE, QR_REVEAL_MS, qrRevealPath, qrShape } from "@/lib/qr-reveal";
import { colors } from "@/theme/colors";

const AnimatedPath = Animated.createAnimatedComponent(Path);

/** A QR code whose modules spread from the center when it appears, around the app's mark. */
export function RevealQr({ value, size }: { value: string; size: number }) {
  const reduceMotion = useReducedMotion();
  const shape = useMemo(() => qrShape(value), [value]);
  const progress = useSharedValue(reduceMotion ? 1 : 0);

  useEffect(() => {
    if (reduceMotion) {
      progress.value = 1;
      return;
    }
    progress.value = 0;
    progress.value = withDelay(
      30,
      withTiming(1, { duration: QR_REVEAL_MS, easing: Easing.linear }),
    );
  }, [progress, reduceMotion]);

  const animatedProps = useAnimatedProps(() => ({ d: qrRevealPath(shape, progress.value) }));
  const badge = size * QR_BADGE_SHARE * 0.9;

  return (
    <View testID="wallet-qr" style={{ height: size, width: size }}>
      <Svg width={size} height={size} viewBox={`0 0 ${shape.size} ${shape.size}`}>
        <AnimatedPath animatedProps={animatedProps} fill={colors.passInk} />
      </Svg>
      <View
        style={{
          alignItems: "center",
          backgroundColor: colors.passInk,
          borderRadius: badge / 2,
          height: badge,
          justifyContent: "center",
          left: (size - badge) / 2,
          position: "absolute",
          top: (size - badge) / 2,
          width: badge,
        }}
      >
        <Image
          accessible={false}
          source={require("@/assets/images/iso.svg")}
          contentFit="contain"
          tintColor={colors.qrBackground}
          style={{ height: badge * 0.62, width: badge * 0.62 }}
        />
      </View>
    </View>
  );
}
