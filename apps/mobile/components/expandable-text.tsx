import { useState } from "react";
import { Text, View } from "react-native";
import { PressableFeedback } from "@/components/pressable-feedback";
import { useLocale } from "@/lib/i18n";
import { colors, type } from "@/theme";

const LINES = 4;

const textStyle = { color: colors.label, fontSize: type.callout.fontSize, lineHeight: 23 } as const;

/** Plain readable text, clamped with a trailing More when it runs long. */
export function ExpandableText({ text }: { text: string }) {
  const { t } = useLocale();
  const [expanded, setExpanded] = useState(false);
  const [clamped, setClamped] = useState(false);
  return (
    <View style={{ gap: 6 }}>
      <Text selectable numberOfLines={expanded ? undefined : LINES} style={textStyle}>
        {text}
      </Text>
      {/* iOS reports only the clamped lines, so measure an unclamped copy. */}
      <Text
        accessible={false}
        importantForAccessibility="no-hide-descendants"
        pointerEvents="none"
        onTextLayout={(event) => setClamped(event.nativeEvent.lines.length > LINES)}
        style={[textStyle, { opacity: 0, position: "absolute", left: 0, right: 0 }]}
      >
        {text}
      </Text>
      {clamped && !expanded ? (
        <PressableFeedback
          feedback="opacity"
          accessibilityRole="button"
          onPress={() => setExpanded(true)}
          style={{
            alignSelf: "flex-end",
            minHeight: 44,
            justifyContent: "center",
            paddingHorizontal: 8,
          }}
        >
          <Text
            style={{ color: colors.accent, fontSize: type.callout.fontSize, fontWeight: "600" }}
          >
            {t("companyMore")}
          </Text>
        </PressableFeedback>
      ) : null}
    </View>
  );
}
