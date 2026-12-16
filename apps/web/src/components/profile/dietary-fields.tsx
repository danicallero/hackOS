"use client";

import { useRef, useState } from "react";
import { useFormContext } from "react-hook-form";
import { ContextualError } from "@/components/common/contextual-error";
import { ChoiceRow } from "@/components/common/form-rows";
import { MultiSelect } from "@/components/common/multi-select";
import { FormControl, FormField, FormItem, FormLabel, FormMessage } from "@/components/ui/form";
import { Textarea } from "@/components/ui/textarea";
import { useFoodIntolerances } from "@/hooks/use-food-intolerances";
import { pickText, useLocale } from "@/lib/i18n";

export interface DietaryFormValues {
  noRestrictions: boolean;
  foodIntolerances: string[];
  foodIntoleranceNotes: string;
}

/**
 * Dietary answer shared by the profile and the invite claim (#933): "none" or
 * "some" is asked first and the details open only for "some", so the notes
 * field never has to carry a "nothing". Place it inside a `Form` whose values extend
 * `DietaryFormValues`.
 */
export function DietaryFields({
  locked: dietaryLocked = false,
  note,
}: {
  locked?: boolean;
  /** Data-handling policy shown under the picker. */
  note?: string;
}) {
  const { t, language } = useLocale();
  const form = useFormContext<DietaryFormValues>();
  const dictionary = useFoodIntolerances();
  const noRestrictions = form.watch("noRestrictions");
  // Restored when "No restrictions" is unticked again.
  const dietaryBeforeNone = useRef({ foodIntolerances: [] as string[], foodIntoleranceNotes: "" });
  const intoleranceOptions = dictionary.intolerances.map((i) => ({
    value: String(i.id),
    label: pickText(i.label, language),
    description: i.description ? pickText(i.description, language) : undefined,
  }));
  const [declaring, setDeclaring] = useState(false);
  const recorded =
    form.watch("foodIntolerances").length > 0 || form.watch("foodIntoleranceNotes").length > 0;
  // Stays open while a recorded answer is being emptied to type another.
  if (recorded && !declaring) setDeclaring(true);
  const some = !noRestrictions && (declaring || recorded);

  function answer(none: boolean) {
    const opts = { shouldDirty: true };
    form.setValue("noRestrictions", none, opts);
    form.clearErrors("noRestrictions");
    setDeclaring(!none);
    if (none) {
      dietaryBeforeNone.current = {
        foodIntolerances: form.getValues("foodIntolerances"),
        foodIntoleranceNotes: form.getValues("foodIntoleranceNotes"),
      };
      form.setValue("foodIntolerances", [], opts);
      form.setValue("foodIntoleranceNotes", "", opts);
    } else if (noRestrictions) {
      const before = dietaryBeforeNone.current;
      form.setValue("foodIntolerances", before.foodIntolerances, opts);
      form.setValue("foodIntoleranceNotes", before.foodIntoleranceNotes, opts);
    }
  }

  return (
    <>
      <FormField
        control={form.control}
        name="noRestrictions"
        render={() => (
          <FormItem>
            <fieldset disabled={dietaryLocked}>
              <legend className="sr-only">{t("dietaryRestrictions")}</legend>
              <ChoiceRow
                type="radio"
                name="dietaryAnswer"
                className="pl-0"
                label={t("noRestrictions")}
                checked={noRestrictions}
                onChange={() => answer(true)}
              />
              <ChoiceRow
                type="radio"
                name="dietaryAnswer"
                className="pl-0"
                label={t("hasRestrictions")}
                checked={some}
                onChange={() => answer(false)}
              />
            </fieldset>
            <FormMessage />
          </FormItem>
        )}
      />
      {some && (
        <div className="space-y-4">
          <FormField
            control={form.control}
            name="foodIntolerances"
            render={({ field }) => (
              <FormItem>
                <FormLabel>{t("foodIntolerances")}</FormLabel>
                {dictionary.error ? (
                  <ContextualError
                    message={t("couldNotLoadDictionary")}
                    onRetry={dictionary.reload}
                  />
                ) : null}
                <FormControl>
                  <MultiSelect
                    options={intoleranceOptions}
                    value={field.value}
                    onChange={field.onChange}
                    placeholder={t("selectIntolerances")}
                    searchPlaceholder={t("searchIntolerances")}
                    emptyText={t("noIntolerances")}
                    disabled={dietaryLocked}
                  />
                </FormControl>
                {note ? <p className="text-muted-foreground text-xs">{note}</p> : null}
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
                <FormControl>
                  <Textarea
                    rows={3}
                    placeholder={t("cateringNotes")}
                    disabled={dietaryLocked}
                    {...field}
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
