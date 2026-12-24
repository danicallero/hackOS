import { Text, useWindowDimensions, View } from "react-native";
import { AppActivityIndicator } from "@/components/app-activity-indicator";
import { PressableFeedback } from "@/components/pressable-feedback";
import { SymbolView } from "@/components/symbol";
import { colors, space, type } from "@/theme";
import { isAccessibilityTextSize } from "@/theme/dynamic-type";

export const STEP_BUTTON_HEIGHT = 54;
const RADIUS = STEP_BUTTON_HEIGHT / 2;

type Action = { label: string; onPress: () => void; disabled?: boolean; busy?: boolean };

export function StepNavigationRow({
  back,
  secondary,
  primary,
}: {
  back?: Action;
  secondary?: Action;
  primary: Action;
}) {
  const ink = colors.onBackdropInverse;
  const stacked = isAccessibilityTextSize(useWindowDimensions().fontScale);
  const second = secondary ? (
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
        justifyContent: "center",
        minHeight: STEP_BUTTON_HEIGHT,
        maxWidth: stacked ? undefined : "50%",
        minWidth: 104,
        paddingHorizontal: space.sm,
        paddingVertical: space.xs,
      }}
    >
      <Text
        numberOfLines={1}
        style={{ color: colors.onBackdrop, fontSize: type.subhead.fontSize, fontWeight: "600" }}
      >
        {secondary.label}
      </Text>
    </PressableFeedback>
  ) : null;
  const row = (
    <View style={{ alignItems: "center", flexDirection: "row", gap: space.xs }}>
      {back ? (
        <PressableFeedback
          accessibilityLabel={back.label}
          accessibilityRole="button"
          disabled={back.disabled}
          feedback="opacity"
          haptic="light"
          onPress={back.onPress}
          style={{
            alignItems: "center",
            backgroundColor: colors.onBackdrop,
            borderRadius: RADIUS,
            height: STEP_BUTTON_HEIGHT,
            justifyContent: "center",
            width: STEP_BUTTON_HEIGHT,
          }}
        >
          <SymbolView accessible={false} name="chevron.left" size={19} tintColor={ink} />
        </PressableFeedback>
      ) : null}
      {stacked ? null : second}
      <PressableFeedback
        accessibilityLabel={primary.label}
        accessibilityRole="button"
        accessibilityState={{ busy: primary.busy, disabled: primary.disabled }}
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
          minHeight: STEP_BUTTON_HEIGHT,
          minWidth: 0,
          opacity: primary.disabled && !primary.busy ? 0.45 : 1,
          paddingHorizontal: space.xl,
          paddingVertical: space.xs,
        }}
      >
        {primary.busy ? (
          <View style={{ left: space.xl, position: "absolute" }}>
            <AppActivityIndicator color={ink} />
          </View>
        ) : null}
        <Text
          numberOfLines={1}
          style={{ color: ink, fontSize: type.callout.fontSize, fontWeight: "700" }}
        >
          {primary.label}
        </Text>
      </PressableFeedback>
    </View>
  );
  if (!stacked || !second) return row;
  return (
    <View style={{ gap: space.xs }}>
      {second}
      {row}
    </View>
  );
}
