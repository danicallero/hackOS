import { Text } from "react-native";
import { GlassView, type GlassViewProps } from "@/components/glass-view";
import { SymbolView, type SymbolViewProps } from "@/components/symbol";
import { colors } from "@/theme/colors";
import { CHROME_MAX_FONT_SIZE_MULTIPLIER } from "@/theme/dynamic-type";
import { radius, type } from "@/theme/tokens";

/**
 * A person's role as a liquid-glass capsule: the role's symbol and its name. Shared by the profile
 * and the wallet stage; `warning` tints it for a person without event access.
 */
export function RolePill({
  accessibilityLabel,
  colorScheme = "auto",
  icon,
  label,
  tone = "accent",
}: {
  accessibilityLabel?: string;
  colorScheme?: GlassViewProps["colorScheme"];
  icon: SymbolViewProps["name"];
  label: string;
  tone?: "accent" | "warning";
}) {
  const stage = colorScheme === "dark";
  const foreground = stage
    ? colors.onStage
    : tone === "warning"
      ? colors.onWarningSurface
      : colors.label;
  return (
    <GlassView
      colorScheme={colorScheme}
      glassEffectStyle="regular"
      tintColor={tone === "warning" && !stage ? colors.warningSurface : undefined}
      style={{
        alignItems: "center",
        borderRadius: radius.full,
        flexDirection: "row",
        gap: 6,
        height: 40,
        paddingHorizontal: 16,
      }}
    >
      <SymbolView accessible={false} name={icon} size={15} tintColor={foreground} />
      <Text
        accessibilityLabel={accessibilityLabel}
        maxFontSizeMultiplier={CHROME_MAX_FONT_SIZE_MULTIPLIER}
        numberOfLines={1}
        selectable
        style={{ color: foreground, fontSize: type.subhead.fontSize, fontWeight: "600" }}
      >
        {label}
      </Text>
    </GlassView>
  );
}
