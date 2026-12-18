import { Text } from "react-native";
import { PageSection } from "@/components/page-section";
import { PressableFeedback } from "@/components/pressable-feedback";
import { useLocale } from "@/lib/i18n";
import { colors, space, type } from "@/theme";

/** The reader's private note on this person, as its own section; a tap edits it. */
export function NoteSection({ note, onPress }: { note: string; onPress: () => void }) {
  const { t } = useLocale();
  return (
    <PageSection title={t("diaryNote")}>
      <PressableFeedback
        feedback="opacity"
        accessibilityRole="button"
        accessibilityHint={t("diaryEditNote")}
        onPress={onPress}
        style={{ paddingVertical: space.xs }}
      >
        <Text style={{ ...type.body, color: colors.label }}>{note}</Text>
      </PressableFeedback>
    </PageSection>
  );
}
