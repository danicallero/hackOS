import { Text, View } from "react-native";
import { GlassView } from "@/components/glass-view";
import { PressableFeedback } from "@/components/pressable-feedback";
import { SymbolView } from "@/components/symbol";
import type { SymbolName } from "@/lib/symbol-names";
import { colors } from "@/theme/colors";
import { space, type } from "@/theme/tokens";

export interface ScannerActionButtonProps {
  label: string;
  icon?: SymbolName;
  onPress: () => void;
  disabled?: boolean;
  primary?: boolean;
  size?: "regular" | "large" | "compact";
  testID?: string;
}

export interface ScannerActionRowProps {
  actions: Omit<ScannerActionButtonProps, "size">[];
  size?: ScannerActionButtonProps["size"];
  gap?: number;
}

export function ScannerActionButton({
  label,
  icon,
  onPress,
  disabled = false,
  primary = false,
  size = "large",
  testID,
}: ScannerActionButtonProps) {
  return (
    <GlassView
      colorScheme="auto"
      isInteractive
      glassEffectStyle="regular"
      style={{
        borderRadius: size === "regular" ? 24 : size === "compact" ? 20 : 28,
        flexGrow: 1,
        overflow: "hidden",
        backgroundColor: primary ? colors.primaryAction : undefined,
      }}
    >
      <PressableFeedback
        testID={testID}
        accessibilityRole="button"
        accessibilityLabel={label}
        accessibilityState={{ disabled }}
        disabled={disabled}
        onPress={onPress}
        style={{
          flexGrow: 1,
          minHeight: size === "regular" ? 48 : 56,
          paddingHorizontal: size === "compact" ? 6 : 20,
          paddingVertical: size === "regular" ? 10 : size === "compact" ? 8 : space.md,
          justifyContent: size === "compact" ? "flex-start" : "center",
        }}
      >
        <View
          style={{
            flexDirection: size === "compact" ? "column" : "row",
            gap: size === "compact" ? 2 : 10,
            alignItems: "center",
            justifyContent: "center",
          }}
        >
          {icon ? (
            <SymbolView
              accessible={false}
              name={icon}
              tintColor={primary ? colors.primaryActionText : colors.label}
              size={20}
            />
          ) : null}
          <Text
            style={{
              color: primary ? colors.primaryActionText : colors.label,
              fontSize: size === "compact" ? type.footnote.fontSize : type.body.fontSize,
              fontWeight: "600",
              flexShrink: 1,
              textAlign: "center",
            }}
          >
            {label}
          </Text>
        </View>
      </PressableFeedback>
    </GlassView>
  );
}

/** Every button takes the height of the tallest one, whatever its label needs (#1895). */
export function ScannerActionRow({ actions, size = "large", gap = 12 }: ScannerActionRowProps) {
  return (
    <View style={{ flexDirection: "row", gap }}>
      {actions.map((action) => (
        <View key={action.label} style={{ flex: 1 }}>
          <ScannerActionButton {...action} size={size} />
        </View>
      ))}
    </View>
  );
}
