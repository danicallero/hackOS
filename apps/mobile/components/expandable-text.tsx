import { useState } from "react";
import { Text, type TextStyle, View } from "react-native";
import { useInk } from "@/components/form-ink";
import { InlineMarkdown } from "@/components/inline-markdown";
import { ActionButton } from "@/components/native-ui";
import { useLocale } from "@/lib/i18n";
import { SELECTABLE_WHEN_CUT } from "@/lib/selectable-text";
import { space, type } from "@/theme";

const textStyle = { fontSize: type.callout.fontSize, lineHeight: type.callout.lineHeight } as const;

export function ExpandableText({
  text,
  lines = 4,
  markdown = false,
  centred = false,
  style,
}: {
  text: string;
  lines?: number;
  /** Draws bold, headings and bullets. */
  markdown?: boolean;
  /** Under a centred header (a profile's), the text and its More are centred too. */
  centred?: boolean;
  style?: TextStyle;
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
        style={[textStyle, { color: ink.label }, centred && { textAlign: "center" }, style]}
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
          style,
          { opacity: 0, position: "absolute", left: 0, right: 0 },
        ]}
      >
        {content}
      </Text>
      {clamped && !expanded ? (
        <ActionButton
          size="compact"
          haptic={false}
          label={t("companyMore")}
          onPress={() => setExpanded(true)}
          style={{ alignSelf: centred ? "center" : "flex-end", paddingHorizontal: space.sm }}
        />
      ) : null}
    </View>
  );
}
