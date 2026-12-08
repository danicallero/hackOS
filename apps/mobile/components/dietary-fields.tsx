import type { Dispatch, SetStateAction } from "react";
import { TextInput, View } from "react-native";
import { useInk } from "@/components/form-ink";
import { Section, Separator, ToggleRow } from "@/components/native-ui";
import { useLocale } from "@/lib/i18n";
import { type DietaryDraft, setNoRestrictions, toggleIntolerance } from "@/lib/profile-tasks";
import type { Intolerance } from "@/lib/use-food-intolerances";
import { type } from "@/theme";

/** H7: the dietary answer editor shared by the profile-tasks sheet and the onboarding journey. */
export function DietaryFields({
  dietary,
  setDietary,
  intolerances,
}: {
  dietary: DietaryDraft;
  setDietary: Dispatch<SetStateAction<DietaryDraft | null>>;
  intolerances: Intolerance[];
}) {
  const { t, language } = useLocale();
  const ink = useInk();
  return (
    <>
      <Section>
        <ToggleRow
          label={t("noRestrictions")}
          value={dietary.noRestrictions}
          onChange={(on) => setDietary((current) => current && setNoRestrictions(current, on))}
        />
      </Section>
      {!dietary.noRestrictions && intolerances.length > 0 ? (
        <Section title={t("accountFoodIntolerances")}>
          {intolerances.map((item, index) => (
            <View key={item.id}>
              {index > 0 ? <Separator /> : null}
              <ToggleRow
                label={item.label[language]}
                value={dietary.intolerances.includes(item.id)}
                onChange={(on) =>
                  setDietary((current) => current && toggleIntolerance(current, item.id, on))
                }
              />
            </View>
          ))}
        </Section>
      ) : null}
      {dietary.noRestrictions ? null : (
        <Section title={t("accountDietaryNotes")} footer={t("dietaryDataHandlingNote")}>
          <TextInput
            accessibilityLabel={t("accountDietaryNotes")}
            multiline
            onChangeText={(notes) => setDietary((current) => current && { ...current, notes })}
            placeholder={t("accountDietaryNotes")}
            keyboardAppearance={ink.scheme}
            placeholderTextColor={ink.tertiaryLabel}
            style={{
              color: ink.label,
              fontSize: type.callout.fontSize,
              lineHeight: 22,
              minHeight: 90,
              padding: 16,
              textAlignVertical: "top",
            }}
            value={dietary.notes}
          />
        </Section>
      )}
    </>
  );
}
