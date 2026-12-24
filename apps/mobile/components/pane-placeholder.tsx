import { useEffect } from "react";
import { Text, View } from "react-native";
import Animated, {
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withTiming,
} from "react-native-reanimated";
import { EmptyArt } from "@/components/empty-art";
import { SymbolView, type SymbolViewProps } from "@/components/symbol";
import type { EmptyArtKind } from "@/lib/brand-artwork";
import { colors, motion, type } from "@/theme";

/** H22-H26, H55: modelled on ContentUnavailableView. */
export function PanePlaceholder({
  icon,
  art,
  title,
  body,
}: {
  icon: SymbolViewProps["name"];
  art: EmptyArtKind;
  title: string;
  body?: string;
}) {
  const reducedMotion = useReducedMotion();
  const opacity = useSharedValue(reducedMotion ? 1 : 0);
  useEffect(() => {
    opacity.set(withTiming(1, { duration: reducedMotion ? 0 : motion.duration.base }));
  }, [opacity, reducedMotion]);
  const fade = useAnimatedStyle(() => ({ opacity: opacity.get() }));
  return (
    <Animated.View style={[{ flex: 1 }, fade]}>
      <View
        accessible
        accessibilityLabel={body ? `${title}. ${body}` : title}
        style={{ alignItems: "center", flex: 1, gap: 8, justifyContent: "center", padding: 32 }}
      >
        <EmptyArt
          kind={art}
          fallback={
            <SymbolView
              accessible={false}
              name={icon}
              size={48}
              tintColor={colors.secondaryLabel}
            />
          }
        />
        <Text style={{ ...type.headline, color: colors.label, textAlign: "center" }}>{title}</Text>
        {body ? (
          <Text style={{ ...type.subhead, color: colors.secondaryLabel, textAlign: "center" }}>
            {body}
          </Text>
        ) : null}
      </View>
    </Animated.View>
  );
}
