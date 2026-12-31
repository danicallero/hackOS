import { Text, View } from "react-native";
import { FieldInput, FieldRow, Section, Separator } from "@/components/native-ui";
import { PressableFeedback } from "@/components/pressable-feedback";
import type { MyReview } from "@/lib/applications";
import { useLocale } from "@/lib/i18n";
import { useMyReview } from "@/lib/use-my-review";
import { colors, MIN_TARGET, radius, space, type } from "@/theme";
import { CHROME_MAX_FONT_SIZE_MULTIPLIER } from "@/theme/dynamic-type";

const SCORES = [0, 1, 2, 3, 4, 5];

/** H13: one tap scores and the note is optional. Pressing the chosen score takes it back. */
export function ApplicationScore({
  responseId,
  review: saved = { score: null, notes: null },
  onSaved,
}: {
  responseId: number;
  review?: MyReview;
  onSaved: () => void;
}) {
  const { t } = useLocale();
  const { review, setScore, setNotes } = useMyReview(responseId, saved, onSaved);
  return (
    <Section title={t("yourReview")}>
      <View
        accessibilityLabel={t("scoreRangeLabel")}
        accessibilityRole="radiogroup"
        style={{ flexDirection: "row", justifyContent: "space-between", padding: space.lg }}
      >
        {SCORES.map((score) => {
          const chosen = review.score === score;
          return (
            <PressableFeedback
              key={score}
              accessibilityLabel={String(score)}
              accessibilityRole="radio"
              accessibilityState={{ checked: chosen }}
              focusRadius={radius.full}
              haptic="selection"
              onPress={() => setScore(chosen ? null : score)}
              style={{
                alignItems: "center",
                backgroundColor: chosen ? colors.primaryAction : colors.quietAction,
                borderRadius: radius.full,
                height: MIN_TARGET,
                justifyContent: "center",
                width: MIN_TARGET,
              }}
            >
              <Text
                maxFontSizeMultiplier={CHROME_MAX_FONT_SIZE_MULTIPLIER}
                style={{
                  ...type.headline,
                  color: chosen ? colors.primaryActionText : colors.label,
                  fontVariant: ["tabular-nums"],
                }}
              >
                {score}
              </Text>
            </PressableFeedback>
          );
        })}
      </View>
      <Separator inset={space.lg} trailingInset={space.lg} />
      <FieldRow label={t("notesLabel")}>
        <FieldInput
          accessibilityLabel={t("notesLabel")}
          multiline
          startsAtOneLine
          value={review.notes ?? ""}
          onChangeText={setNotes}
        />
      </FieldRow>
    </Section>
  );
}
