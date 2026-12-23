"use client";

import { ForkKnifeIcon } from "@phosphor-icons/react/dist/csr/ForkKnife";
import { WarningCircleIcon } from "@phosphor-icons/react/dist/csr/WarningCircle";
import { useId } from "react";
import { useFormContext } from "react-hook-form";
import { ContextualError } from "@/components/common/contextual-error";
import { MultiSelect } from "@/components/common/multi-select";
import { Checkbox } from "@/components/ui/checkbox";
import {
  FormControl,
  FormDescription,
  FormField,
  FormItem,
  FormLabel,
  FormMessage,
} from "@/components/ui/form";
import { Label } from "@/components/ui/label";
import { RadioGroup, RadioOption } from "@/components/ui/radio-group";
import { Textarea } from "@/components/ui/textarea";
import { useFoodIntolerances } from "@/hooks/use-food-intolerances";
import { apiErrorText } from "@/lib/api-error-text";
import { pickText, useLocale } from "@/lib/i18n";

export interface DietaryFormValues {
  hasRestrictions: boolean;
  foodIntolerances: string[];
  foodIntoleranceNotes: string;
}

/** #933. Hidden details are kept, so callers send them only while the box is ticked. */
export function DietaryFields({
  locked: dietaryLocked = false,
  note,
  question,
}: {
  locked?: boolean;
  note?: string;
  /** Guided flow: two explicit answers instead of a box whose default could pass for one. */
  question?: { answered: boolean; onAnswer: () => void };
}) {
  const { t, language } = useLocale();
  const form = useFormContext<DietaryFormValues>();
  const dictionary = useFoodIntolerances();
  const hasRestrictions = form.watch("hasRestrictions");
  const boxId = useId();
  const clearBoxError = () => form.clearErrors(["hasRestrictions", "foodIntolerances"]);
  const intoleranceOptions = dictionary.intolerances.map((i) => ({
    value: String(i.id),
    label: pickText(i.label, language),
    description: i.description ? pickText(i.description, language) : undefined,
  }));
  return (
    <>
      <FormField
        control={form.control}
        name="hasRestrictions"
        render={({ field, fieldState }) => {
          if (question) {
            const answer = (value: boolean) => {
              field.onChange(value);
              question.onAnswer();
              clearBoxError();
            };
            return (
              <FormItem>
                <RadioGroup
                  required
                  error={fieldState.error?.message}
                  label={t("dietaryRestrictions")}
                  variant="card"
                  size="lg"
                  layout="grid"
                  value={question.answered ? (field.value ? "some" : "none") : null}
                  onValueChange={(next) => answer(next === "some")}
                >
                  <RadioOption
                    value="none"
                    icon={ForkKnifeIcon}
                    label={t("onboardingDietaryNone")}
                    description={t("onboardingDietaryNoneBody")}
                  />
                  <RadioOption
                    value="some"
                    icon={WarningCircleIcon}
                    label={t("onboardingDietarySome")}
                    description={t("onboardingDietarySomeBody")}
                  />
                </RadioGroup>
              </FormItem>
            );
          }
          return (
            <FormItem className="flex-row flex-wrap items-center">
              <Checkbox
                id={boxId}
                checked={field.value}
                disabled={dietaryLocked}
                onCheckedChange={(checked) => {
                  field.onChange(checked === true);
                  clearBoxError();
                }}
              />
              <Label htmlFor={boxId} className="font-normal">
                {t("hasRestrictions")}
              </Label>
              <FormMessage className="basis-full" />
            </FormItem>
          );
        }}
      />
      {hasRestrictions && (
        <div className="space-y-4">
          <FormField
            control={form.control}
            name="foodIntolerances"
            render={({ field }) => (
              <FormItem>
                <FormLabel>{t("foodIntolerances")}</FormLabel>
                {dictionary.error ? (
                  <ContextualError
                    message={apiErrorText(dictionary.error, t, t("couldNotLoadDictionary"))}
                    error={dictionary.error}
                    onRetry={dictionary.reload}
                  />
                ) : null}
                <FormControl>
                  <MultiSelect
                    options={intoleranceOptions}
                    value={field.value}
                    onChange={(value) => {
                      field.onChange(value);
                      clearBoxError();
                    }}
                    placeholder={t("selectIntolerances")}
                    searchPlaceholder={t("searchIntolerances")}
                    emptyText={t("noIntolerances")}
                    disabled={dietaryLocked}
                  />
                </FormControl>
                {note ? <p className="type-meta">{note}</p> : null}
                <FormMessage />
              </FormItem>
            )}
          />
          <FormField
            control={form.control}
            name="foodIntoleranceNotes"
            render={({ field }) => (
              <FormItem>
                <FormLabel>{t("otherDietaryNotes")}</FormLabel>
                <FormDescription>{t("cateringNotes")}</FormDescription>
                <FormControl>
                  <Textarea
                    rows={3}
                    disabled={dietaryLocked}
                    {...field}
                    onChange={(event) => {
                      field.onChange(event);
                      clearBoxError();
                    }}
                  />
                </FormControl>
                <FormMessage />
              </FormItem>
            )}
          />
        </div>
      )}
    </>
  );
}
