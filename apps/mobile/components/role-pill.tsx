import { Text } from "react-native";
import { GlassView, type GlassViewProps } from "@/components/glass-view";
import { PressableFeedback } from "@/components/pressable-feedback";
import { SymbolView, type SymbolViewProps } from "@/components/symbol";
import { SELECTABLE_WHEN_CUT } from "@/lib/selectable-text";
import { colors } from "@/theme/colors";
import { CHROME_MAX_FONT_SIZE_MULTIPLIER } from "@/theme/dynamic-type";
import { radius, type } from "@/theme/tokens";

const ROLE_PILL_SYMBOL = 15;
const ROLE_PILL_GAP = 6;
const ROLE_PILL_PADDING = 16;
/** Average semibold subhead character advance, as a share of the font size. */
const CHARACTER_WIDTH = 0.56;

/** Estimate before layout, for what has to keep clear from the first frame. */
export function rolePillWidth(label: string, fontScale: number) {
  const fontSize = type.subhead.fontSize * Math.min(fontScale, CHROME_MAX_FONT_SIZE_MULTIPLIER);
  return (
    2 * ROLE_PILL_PADDING +
    ROLE_PILL_SYMBOL +
    ROLE_PILL_GAP +
    label.length * CHARACTER_WIDTH * fontSize
  );
}

/** H28: with `onPress` it is Account's ticket button, in the shape the role takes on the stage. */
export function RolePill({
  accessibilityLabel,
  colorScheme = "auto",
  expanded,
  icon,
  label,
  onPress,
  testID,
  tone = "accent",
}: {
  accessibilityLabel?: string;
  colorScheme?: GlassViewProps["colorScheme"];
  expanded?: boolean;
  icon: SymbolViewProps["name"];
  label: string;
  onPress?: () => void;
  testID?: string;
  tone?: "accent" | "warning";
}) {
  const stage = colorScheme === "dark";
  const foreground = stage
    ? colors.onStage
    : tone === "warning"
      ? colors.onWarningSurface
      : colors.label;
  const content = (
    <>
      <SymbolView accessible={false} name={icon} size={ROLE_PILL_SYMBOL} tintColor={foreground} />
      <Text
        accessibilityLabel={onPress ? undefined : accessibilityLabel}
        maxFontSizeMultiplier={CHROME_MAX_FONT_SIZE_MULTIPLIER}
        numberOfLines={1}
        selectable={!onPress && SELECTABLE_WHEN_CUT}
        style={{
          color: foreground,
          flexShrink: 1,
          fontSize: type.subhead.fontSize,
          fontWeight: "600",
        }}
      >
        {label}
      </Text>
    </>
  );
  const glass = {
    colorScheme,
    glassEffectStyle: "regular",
    tintColor: tone === "warning" && !stage ? colors.warningSurface : undefined,
  } as const;
  if (!onPress) {
    return (
      <GlassView {...glass} style={capsule}>
        {content}
      </GlassView>
    );
  }
  return (
    <GlassView {...glass} isInteractive style={{ borderRadius: radius.full }}>
      <PressableFeedback
        feedback="opacity"
        focusRadius={radius.full}
        testID={testID}
        accessibilityLabel={accessibilityLabel ?? label}
        accessibilityRole="button"
        accessibilityState={expanded === undefined ? undefined : { expanded }}
        onPress={onPress}
        style={[capsule, { cursor: "pointer" }]}
      >
        {content}
      </PressableFeedback>
    </GlassView>
  );
}

const capsule = {
  alignItems: "center",
  borderRadius: radius.full,
  flexDirection: "row",
  gap: ROLE_PILL_GAP,
  height: 44,
  paddingHorizontal: ROLE_PILL_PADDING,
} as const;
