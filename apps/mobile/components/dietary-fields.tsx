import type { Dispatch, SetStateAction } from "react";
import { View } from "react-native";
import { CheckRow } from "@/components/check-row";
import { FieldInput, FieldRow, Section, Separator, ToggleRow } from "@/components/native-ui";
import { type DietaryDraft, setNoRestrictions, toggleIntolerance } from "@/lib/dietary";
import { useLocale } from "@/lib/i18n";
import type { Intolerance } from "@/lib/use-food-intolerances";

/** H7. */
export function DietaryFields({
  dietary,
  setDietary,
  intolerances,
  disabled = false,
  showTitle = true,
}: {
  dietary: DietaryDraft;
  setDietary: Dispatch<SetStateAction<DietaryDraft | null>>;
  intolerances: Intolerance[];
  disabled?: boolean;
  /** Off under a page title that already names the list. */
  showTitle?: boolean;
}) {
  const { t, language } = useLocale();
  return (
    <>
      <Section>
        <ToggleRow
          label={t("noRestrictions")}
          value={dietary.noRestrictions}
          disabled={disabled}
          onChange={(on) => setDietary((current) => current && setNoRestrictions(current, on))}
        />
      </Section>
      {!dietary.noRestrictions && intolerances.length > 0 ? (
        <Section title={showTitle ? t("accountFoodIntolerances") : undefined}>
          {intolerances.map((item, index) => (
            <View key={item.id}>
              {index > 0 ? <Separator /> : null}
              <CheckRow
                role="checkbox"
                label={item.label[language]}
                selected={dietary.intolerances.includes(item.id)}
                disabled={disabled}
                onPress={() =>
                  setDietary(
                    (current) =>
                      current &&
                      toggleIntolerance(current, item.id, !current.intolerances.includes(item.id)),
                  )
                }
              />
            </View>
          ))}
        </Section>
      ) : null}
      {dietary.noRestrictions ? null : (
        <Section footer={t("dietaryDataHandlingNote")}>
          <FieldRow label={t("accountDietaryNotes")}>
            <FieldInput
              accessibilityLabel={t("accountDietaryNotes")}
              editable={!disabled}
              multiline
              onChangeText={(notes) => setDietary((current) => current && { ...current, notes })}
              value={dietary.notes}
            />
          </FieldRow>
        </Section>
      )}
    </>
  );
}
