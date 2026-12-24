import { useWindowDimensions, View } from "react-native";
import { BACKDROP_INK, InkContext } from "@/components/form-ink";
import { ACTION_HEIGHT, ActionButton } from "@/components/native-ui";
import { PressableFeedback } from "@/components/pressable-feedback";
import { SymbolView } from "@/components/symbol";
import { colors, radius, space } from "@/theme";
import { isAccessibilityTextSize } from "@/theme/dynamic-type";

type Action = { label: string; onPress: () => void; disabled?: boolean; busy?: boolean };

/** The dock of a page on a wash: back, a way out and the main action, all one height. */
export function StepNavigationRow({
  back,
  secondary,
  primary,
}: {
  back?: Action;
  secondary?: Action;
  primary: Action;
}) {
  const stacked = isAccessibilityTextSize(useWindowDimensions().fontScale);
  const second = secondary ? (
    <ActionButton
      {...secondary}
      variant="quiet"
      style={{ maxWidth: stacked ? undefined : "50%", minWidth: 104 }}
    />
  ) : null;
  return (
    <InkContext.Provider value={BACKDROP_INK}>
      <View style={{ gap: space.xs }}>
        {stacked ? second : null}
        <View style={{ alignItems: "center", flexDirection: "row", gap: space.xs }}>
          {back ? (
            <PressableFeedback
              accessibilityLabel={back.label}
              accessibilityRole="button"
              disabled={back.disabled}
              focusRadius={radius.full}
              haptic="light"
              onPress={back.onPress}
              style={{
                alignItems: "center",
                backgroundColor: colors.onBackdrop,
                borderRadius: radius.full,
                height: ACTION_HEIGHT,
                justifyContent: "center",
                width: ACTION_HEIGHT,
              }}
            >
              <SymbolView
                accessible={false}
                name="chevron.left"
                size={19}
                tintColor={colors.onBackdropInverse}
                weight="semibold"
              />
            </PressableFeedback>
          ) : null}
          {stacked ? null : second}
          <ActionButton {...primary} variant="filled" style={{ flex: 1, minWidth: 0 }} />
        </View>
      </View>
    </InkContext.Provider>
  );
}
