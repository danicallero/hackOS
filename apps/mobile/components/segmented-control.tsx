import { Text, View } from "react-native";
import { PressableFeedback } from "@/components/pressable-feedback";
import { useColorScheme } from "@/components/useColorScheme";
import { colors } from "@/theme/colors";
import { CHROME_MAX_FONT_SIZE_MULTIPLIER, CHROME_MIN_FONT_SCALE } from "@/theme/dynamic-type";
import { MIN_TARGET, radius, type } from "@/theme/tokens";

export interface SegmentedControlProps {
  values: string[];
  selectedIndex: number;
  onChange: (index: number) => void;
  label: string;
  /** For a surface dark in both appearances. */
  appearance?: "dark";
}

const TRACK_PADDING = 2;
/** For a button that stands beside it. */
export const SEGMENTED_HEIGHT = MIN_TARGET + TRACK_PADDING * 2;

/** iOS resolves segmented-control.ios.tsx instead. */
export function SegmentedControl({
  values,
  selectedIndex,
  onChange,
  label,
  appearance,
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
        padding: TRACK_PADDING,
      }}
    >
      {values.map((value, index) => {
        const selected = index === selectedIndex;
        return (
          <PressableFeedback
            focusRadius={radius.chip}
            haptic="selection"
            key={value}
            accessibilityLabel={value}
            accessibilityRole="tab"
            accessibilityState={{ selected }}
            accessibilityValue={{
              max: values.length,
              min: 1,
              now: selectedIndex + 1,
            }}
            onPress={() => onChange(index)}
            style={{
              alignItems: "center",
              backgroundColor: selected ? thumb : colors.transparent,
              borderCurve: "continuous",
              borderRadius: radius.chip,
              boxShadow: selected ? colors.controlShadow : undefined,
              flex: 1,
              justifyContent: "center",
              minHeight: MIN_TARGET,
              paddingHorizontal: 8,
            }}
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
          </PressableFeedback>
        );
      })}
    </View>
  );
}
