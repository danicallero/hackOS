import { useState } from "react";
import { Text, View } from "react-native";
import { useInk } from "@/components/form-ink";
import { InlineMarkdown } from "@/components/inline-markdown";
import { PressableFeedback } from "@/components/pressable-feedback";
import { useLocale } from "@/lib/i18n";
import { SELECTABLE_WHEN_CUT } from "@/lib/selectable-text";
import { type } from "@/theme";

const textStyle = { fontSize: type.callout.fontSize, lineHeight: 23 } as const;

export function ExpandableText({
  text,
  lines = 4,
  markdown = false,
  centred = false,
}: {
  text: string;
  lines?: number;
  /** Draws bold, headings and bullets. */
  markdown?: boolean;
  /** Under a centred header (a profile's), the text and its More are centred too. */
  centred?: boolean;
}) {
  const { t } = useLocale();
  const ink = useInk();
  const [expanded, setExpanded] = useState(false);
  const [clamped, setClamped] = useState(false);
  const content = markdown ? <InlineMarkdown text={text} /> : text;
  return (
    <View style={{ gap: 6 }}>
      <Text
        selectable={expanded || SELECTABLE_WHEN_CUT}
        numberOfLines={expanded ? undefined : lines}
        style={[textStyle, { color: ink.label }, centred && { textAlign: "center" }]}
      >
        {content}
      </Text>
      {/* iOS reports only the clamped lines, so measure an unclamped copy. */}
      <Text
        accessible={false}
        importantForAccessibility="no-hide-descendants"
        pointerEvents="none"
        onTextLayout={(event) => setClamped(event.nativeEvent.lines.length > lines)}
        style={[
          textStyle,
          centred && { textAlign: "center" },
          { opacity: 0, position: "absolute", left: 0, right: 0 },
        ]}
      >
        {content}
      </Text>
      {clamped && !expanded ? (
        <PressableFeedback
          feedback="opacity"
          accessibilityRole="button"
          onPress={() => setExpanded(true)}
          style={{
            alignSelf: centred ? "center" : "flex-end",
            minHeight: 44,
            justifyContent: "center",
            paddingHorizontal: 8,
          }}
        >
          <Text style={{ color: ink.action, fontSize: type.callout.fontSize, fontWeight: "600" }}>
            {t("companyMore")}
          </Text>
        </PressableFeedback>
      ) : null}
    </View>
  );
}
