import type { ReactNode } from "react";
import { Text, View } from "react-native";
import { AppActivityIndicator } from "@/components/app-activity-indicator";
import { PageSection } from "@/components/page-section";
import { PressableFeedback } from "@/components/pressable-feedback";
import { useLocale } from "@/lib/i18n";
import { colors, radius, space, type } from "@/theme";

export type ProfileAction = {
  key: string;
  label: string;
  /** What the tap does, where the short label leaves it out (Remove from favorites). */
  accessibilityLabel?: string;
  icon: ReactNode;
  onPress: () => void;
  busy?: boolean;
  selected?: boolean;
};

/** The reader's own actions on a person, under the header (#935): capsules, icon and label. */
export function ProfileActionBar({ actions }: { actions: ProfileAction[] }) {
  if (actions.length === 0) return null;
  return (
    <View style={{ flexDirection: "row", gap: space.sm, justifyContent: "center" }}>
      {actions.map((action) => (
        <PressableFeedback
          key={action.key}
          feedback="scale"
          accessibilityRole="button"
          accessibilityLabel={action.accessibilityLabel ?? action.label}
          accessibilityState={{
            busy: action.busy,
            disabled: action.busy,
            selected: action.selected,
          }}
          disabled={action.busy}
          onPress={action.onPress}
          style={{
            alignItems: "center",
            backgroundColor: colors.glassCard,
            borderCurve: "continuous",
            borderRadius: radius.full,
            flexDirection: "row",
            gap: space.xs,
            height: 40,
            paddingHorizontal: space.lg,
          }}
        >
          {action.busy ? <AppActivityIndicator color={colors.label} /> : action.icon}
          <Text
            numberOfLines={1}
            style={{ ...type.subhead, color: colors.label, fontWeight: "600" }}
          >
            {action.label}
          </Text>
        </PressableFeedback>
      ))}
    </View>
  );
}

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
