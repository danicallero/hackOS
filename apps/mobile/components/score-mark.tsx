import { Text, View } from "react-native";
import { colors, radius, space, type } from "@/theme";
import { CHROME_MAX_FONT_SIZE_MULTIPLIER } from "@/theme/dynamic-type";

/** H13: a score given to an application, filled when it is the reader's own. */
export function ScoreMark({
  score,
  own = false,
  size = space.xxl,
  label,
}: {
  score: number | string;
  own?: boolean;
  size?: number;
  label?: string;
}) {
  return (
    <View
      accessible={label !== undefined}
      accessibilityLabel={label}
      style={{
        alignItems: "center",
        backgroundColor: own ? colors.primaryAction : colors.quietAction,
        borderRadius: radius.full,
        height: size,
        justifyContent: "center",
        minWidth: size,
        paddingHorizontal: space.xs,
      }}
    >
      <Text
        maxFontSizeMultiplier={CHROME_MAX_FONT_SIZE_MULTIPLIER}
        style={{
          ...type.subhead,
          color: own ? colors.primaryActionText : colors.label,
          fontVariant: ["tabular-nums"],
          fontWeight: "600",
        }}
      >
        {score}
      </Text>
    </View>
  );
}
