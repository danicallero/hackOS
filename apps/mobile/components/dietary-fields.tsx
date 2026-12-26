import type { Dispatch, SetStateAction } from "react";
import { View } from "react-native";
import { useInk } from "@/components/form-ink";
import { InkTextInput } from "@/components/ink-text-input";
import { Section, Separator, ToggleRow } from "@/components/native-ui";
import { type DietaryDraft, setNoRestrictions, toggleIntolerance } from "@/lib/dietary";
import { useLocale } from "@/lib/i18n";
import type { Intolerance } from "@/lib/use-food-intolerances";
import { type } from "@/theme";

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
  const ink = useInk();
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
              <ToggleRow
                label={item.label[language]}
                value={dietary.intolerances.includes(item.id)}
                disabled={disabled}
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
          <InkTextInput
            accessibilityLabel={t("accountDietaryNotes")}
            editable={!disabled}
            multiline
            onChangeText={(notes) => setDietary((current) => current && { ...current, notes })}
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
