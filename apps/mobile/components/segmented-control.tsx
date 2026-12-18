import { Pressable, Text, View } from "react-native";
import { useColorScheme } from "@/components/useColorScheme";
import { haptic } from "@/lib/haptics";
import { colors } from "@/theme/colors";
import { CHROME_MAX_FONT_SIZE_MULTIPLIER, CHROME_MIN_FONT_SCALE } from "@/theme/dynamic-type";
import { radius, type } from "@/theme/tokens";

export interface SegmentedControlProps {
  values: string[];
  selectedIndex: number;
  onChange: (index: number) => void;
  label: string;
  /** Fixed appearance, for a control over a surface that is dark in both. */
  appearance?: "dark";
  /** Shown greyed out, its choice still visible, and not answerable. */
  disabled?: boolean;
}

/** Cross-platform fallback; iOS resolves segmented-control.ios.tsx instead. */
export function SegmentedControl({
  values,
  selectedIndex,
  onChange,
  label,
  appearance,
  disabled = false,
}: SegmentedControlProps) {
  const dark = appearance === "dark";
  // The thumb must stand out from the track in both appearances.
  const systemThumb = useColorScheme() === "dark" ? colors.separator : colors.surface;
  const thumb = dark ? colors.stageSelection : systemThumb;
  return (
    <View
      accessibilityLabel={label}
      accessibilityRole="tablist"
      style={{
        // A wash, not a surface color: Android's elevated surface is the page's own color.
        backgroundColor: dark ? colors.stageSelection : colors.hover,
        borderCurve: "continuous",
        borderRadius: radius.control,
        flexDirection: "row",
        gap: 2,
        padding: 2,
      }}
    >
      {values.map((value, index) => {
        const selected = index === selectedIndex;
        return (
          <Pressable
            key={value}
            accessibilityLabel={value}
            accessibilityRole="tab"
            accessibilityState={{ disabled, selected }}
            disabled={disabled}
            accessibilityValue={{
              max: values.length,
              min: 1,
              now: selectedIndex + 1,
            }}
            onPress={() => {
              void haptic("selection");
              onChange(index);
            }}
            style={({ pressed }) => ({
              alignItems: "center",
              backgroundColor: selected ? thumb : colors.transparent,
              borderCurve: "continuous",
              borderRadius: radius.chip,
              boxShadow: selected ? colors.controlShadow : undefined,
              flex: 1,
              justifyContent: "center",
              minHeight: 44,
              opacity: disabled ? 0.4 : pressed ? 0.65 : 1,
              paddingHorizontal: 8,
            })}
          >
            <Text
              // H55: one line like the iOS control; a long label shrinks instead of wrapping.
              numberOfLines={1}
              adjustsFontSizeToFit
              minimumFontScale={CHROME_MIN_FONT_SCALE}
              maxFontSizeMultiplier={CHROME_MAX_FONT_SIZE_MULTIPLIER}
              style={{
                color: dark ? colors.onStage : colors.label,
                fontSize: type.footnote.fontSize,
                fontWeight: selected ? "600" : "500",
                flexShrink: 1,
                textAlign: "center",
              }}
            >
              {value}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}
