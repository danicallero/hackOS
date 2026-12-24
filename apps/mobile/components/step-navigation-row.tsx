import { useWindowDimensions, View } from "react-native";
import { BACKDROP_INK, InkContext } from "@/components/form-ink";
import { GlassIconButton } from "@/components/glass-icon-button";
import { ACTION_HEIGHT, ActionButton } from "@/components/native-ui";
import { space } from "@/theme";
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
            <GlassIconButton
              accessibilityLabel={back.label}
              disabled={back.disabled}
              icon="chevron.left"
              iconSize={19}
              onPress={back.onPress}
              size={ACTION_HEIGHT}
            />
          ) : null}
          {stacked ? null : second}
          <ActionButton {...primary} variant="filled" style={{ flex: 1, minWidth: 0 }} />
        </View>
      </View>
    </InkContext.Provider>
  );
}
