import type { ComponentProps } from "react";
import { Text, View } from "react-native";
import { washSurface } from "@/components/activity-hero";
import { PressableFeedback } from "@/components/pressable-feedback";
import { SymbolView } from "@/components/symbol";
import { CHROME_MAX_FONT_SIZE_MULTIPLIER, colors, radius, space, type } from "@/theme";

export interface ActivityAction {
  key: string;
  icon: ComponentProps<typeof SymbolView>["name"];
  label: string;
  accessibilityLabel?: string;
  selected?: boolean;
  /** Filled with the action colour; at most one. */
  primary?: boolean;
  onPress: () => void;
}

/** H45: equal tiles; a lone action is a wide button, not an orphan tile. */
export function ActivityActions({ actions }: { actions: ActivityAction[] }) {
  if (actions.length === 0) return null;
  const alone = actions.length === 1;
  return (
    <View style={{ flexDirection: "row", gap: space.sm }}>
      {actions.map((action) => {
        const color = action.primary ? colors.primaryActionText : colors.label;
        return (
          <View key={action.key} style={{ flex: 1 }}>
            <PressableFeedback
              feedback="scale"
              accessibilityRole="button"
              accessibilityLabel={action.accessibilityLabel ?? action.label}
              accessibilityState={{ selected: action.selected }}
              onPress={action.onPress}
              style={{
                alignItems: "center",
                backgroundColor: action.primary
                  ? colors.primaryAction
                  : (washSurface ?? colors.surface),
                borderCurve: "continuous",
                borderRadius: alone ? radius.full : radius.container,
                flexDirection: alone ? "row" : "column",
                gap: alone ? space.sm : space.xs,
                justifyContent: "center",
                minHeight: alone ? 50 : 68,
                paddingHorizontal: space.sm,
              }}
            >
              <SymbolView accessible={false} name={action.icon} size={20} tintColor={color} />
              <Text
                adjustsFontSizeToFit
                maxFontSizeMultiplier={CHROME_MAX_FONT_SIZE_MULTIPLIER}
                minimumFontScale={0.75}
                numberOfLines={1}
                style={[alone ? type.headline : type.footnote, { color, fontWeight: "600" }]}
              >
                {action.label}
              </Text>
            </PressableFeedback>
          </View>
        );
      })}
    </View>
  );
}
