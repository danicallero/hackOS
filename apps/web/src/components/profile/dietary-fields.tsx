"use client";

import { ForkKnifeIcon } from "@phosphor-icons/react/dist/csr/ForkKnife";
import { WarningCircleIcon } from "@phosphor-icons/react/dist/csr/WarningCircle";
import { useId } from "react";
import { useFormContext } from "react-hook-form";
import { ChoiceCard } from "@/components/common/choice-card";
import { ContextualError } from "@/components/common/contextual-error";
import { MultiSelect } from "@/components/common/multi-select";
import { Checkbox } from "@/components/ui/checkbox";
import { FormControl, FormField, FormItem, FormLabel, FormMessage } from "@/components/ui/form";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { useFoodIntolerances } from "@/hooks/use-food-intolerances";
import { pickText, useLocale } from "@/lib/i18n";

export interface DietaryFormValues {
  hasRestrictions: boolean;
  foodIntolerances: string[];
  foodIntoleranceNotes: string;
}

/**
 * Dietary answer shared by the profile and the invite claim (#933): one
 * unticked box means none, and the details open only once it is ticked. Place it
 * inside a `Form` whose values extend `DietaryFormValues`; hidden details are
 * kept, so callers send them only while the box is ticked.
 */
export function DietaryFields({
  locked: dietaryLocked = false,
  note,
  question,
}: {
  locked?: boolean;
  /** Data-handling policy shown under the picker. */
  note?: string;
  /** Guided flow: two explicit answers instead of a box whose default could pass for one. */
  question?: { answered: boolean; onAnswer: () => void };
}) {
  const { t, language } = useLocale();
  const form = useFormContext<DietaryFormValues>();
  const dictionary = useFoodIntolerances();
  const hasRestrictions = form.watch("hasRestrictions");
  const boxId = useId();
  const clearBoxError = () => form.clearErrors("hasRestrictions");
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
        render={({ field }) => {
          if (question) {
            const answer = (value: boolean) => {
              field.onChange(value);
              question.onAnswer();
              clearBoxError();
            };
            return (
              <FormItem>
                <div
                  role="radiogroup"
                  aria-label={t("dietaryRestrictions")}
                  className="grid gap-3 sm:grid-cols-2"
                >
                  <ChoiceCard
                    icon={ForkKnifeIcon}
                    title={t("onboardingDietaryNone")}
                    body={t("onboardingDietaryNoneBody")}
                    checked={question.answered && !field.value}
                    onSelect={() => answer(false)}
                  />
                  <ChoiceCard
                    icon={WarningCircleIcon}
                    title={t("onboardingDietarySome")}
                    body={t("onboardingDietarySomeBody")}
                    checked={question.answered && field.value}
                    onSelect={() => answer(true)}
                  />
                </div>
                <FormMessage />
              </FormItem>
            );
          }
          return (
            <FormItem className="flex flex-wrap items-center gap-2">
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
                    message={t("couldNotLoadDictionary")}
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
