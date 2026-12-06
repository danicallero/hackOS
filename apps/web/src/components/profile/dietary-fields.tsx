"use client";

import { useRef } from "react";
import { useFormContext } from "react-hook-form";
import { ContextualError } from "@/components/common/contextual-error";
import { MultiSelect } from "@/components/common/multi-select";
import { Checkbox } from "@/components/ui/checkbox";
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
 * Dietary answer shared by the profile and the invite claim (#933): an empty
 * answer must be an explicit "No restrictions", so the notes field never has to
 * carry a "nothing". Place it inside a `Form` whose values extend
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

  return (
    <>
      <FormField
        control={form.control}
        name="noRestrictions"
        render={({ field }) => (
          <FormItem className="flex flex-wrap items-center gap-2">
            <FormControl>
              <Checkbox
                checked={field.value}
                disabled={dietaryLocked}
                onCheckedChange={(checked) => {
                  const none = checked === true;
                  field.onChange(none);
                  form.clearErrors("noRestrictions");
                  const opts = { shouldDirty: true };
                  if (none) {
                    dietaryBeforeNone.current = {
                      foodIntolerances: form.getValues("foodIntolerances"),
                      foodIntoleranceNotes: form.getValues("foodIntoleranceNotes"),
                    };
                    form.setValue("foodIntolerances", [], opts);
                    form.setValue("foodIntoleranceNotes", "", opts);
                  } else {
                    const before = dietaryBeforeNone.current;
                    form.setValue("foodIntolerances", before.foodIntolerances, opts);
                    form.setValue("foodIntoleranceNotes", before.foodIntoleranceNotes, opts);
                  }
                }}
              />
            </FormControl>
            <FormLabel className="font-normal">{t("noRestrictions")}</FormLabel>
            <FormMessage className="basis-full" />
          </FormItem>
        )}
      />
      {!noRestrictions && (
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
                    disabled={dietaryLocked || noRestrictions}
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
                    disabled={dietaryLocked || noRestrictions}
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
