import { Text } from "react-native";
import { GlassView } from "@/components/glass-view";
import { PressableFeedback } from "@/components/pressable-feedback";
import { SymbolView } from "@/components/symbol";
import { useLocale } from "@/lib/i18n";
import { radius, space, type } from "@/theme";
import { colors } from "@/theme/colors";

export function ScannerErrorCard({
  message,
  onDismiss,
}: {
  message: string;
  onDismiss: () => void;
}) {
  const { t } = useLocale();
  return (
    <GlassView
      colorScheme="auto"
      glassEffectStyle="regular"
      style={{
        borderRadius: radius.container,
        marginTop: 12,
        minHeight: 60,
        overflow: "hidden",
      }}
    >
      <PressableFeedback
        accessibilityLabel={message}
        accessibilityHint={t("close")}
        accessibilityRole="button"
        accessibilityLiveRegion="assertive"
        onPress={onDismiss}
        style={{
          minHeight: 60,
          alignItems: "center",
          justifyContent: "center",
          flexDirection: "row",
          gap: space.sm,
          padding: space.lg,
        }}
      >
        <SymbolView
          accessible={false}
          name="xmark.circle.fill"
          tintColor={colors.destructive}
          size={20}
        />
        <Text
          selectable
          style={{
            ...type.compact,
            color: colors.label,
            flexShrink: 1,
            fontWeight: "600",
            textAlign: "center",
          }}
        >
          {message}
        </Text>
      </PressableFeedback>
    </GlassView>
  );
}
