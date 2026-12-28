import type { ColorValue } from "react-native";
import Animated, { type SharedValue, useAnimatedStyle } from "react-native-reanimated";

const PARTICLES = 10;

interface BurstProps {
  progress: SharedValue<number>;
  /** How far from the centre they start and, the farthest, end. */
  from?: number;
  reach: number;
  /** The diameter of the largest. */
  size?: number;
  /** One, or two that alternate. */
  tints: readonly ColorValue[];
}

/** #935: what flies out where two things meet. `progress` runs from 0, unseen, to 1, gone. */
export function Burst(props: BurstProps) {
  return Array.from({ length: PARTICLES }, (_, index) => (
    // biome-ignore lint/suspicious/noArrayIndexKey: a fixed ring of identical particles.
    <Particle key={index} index={index} {...props} />
  ));
}

function Particle({
  index,
  progress,
  from = 0,
  reach,
  size = 10,
  tints,
}: BurstProps & { index: number }) {
  const angle = (index / PARTICLES) * Math.PI * 2;
  const far = index % 2 === 0;
  const travel = (reach - from) * (far ? 1 : 0.73);
  const diameter = far ? size : size * 0.7;
  const style = useAnimatedStyle(() => {
    const distance = from + travel * progress.value;
    return {
      opacity: progress.value > 0 ? 1 - progress.value : 0,
      transform: [
        { translateX: Math.cos(angle) * distance },
        { translateY: Math.sin(angle) * distance },
        { scale: 1 - progress.value * 0.7 },
      ],
    };
  });
  return (
    <Animated.View
      pointerEvents="none"
      style={[
        {
          backgroundColor: tints[index % tints.length],
          borderRadius: diameter / 2,
          height: diameter,
          position: "absolute",
          width: diameter,
        },
        style,
      ]}
    />
  );
}
