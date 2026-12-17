"use client";

import { LockSimpleIcon } from "@phosphor-icons/react/dist/csr/LockSimple";
import { useState } from "react";
import { ContextualError } from "@/components/common/contextual-error";
import {
  StepAlternatives,
  type StepProps,
  useFormSubmit,
} from "@/components/onboarding/onboarding-steps";
import { PersonalDetails } from "@/components/profile/personal-details";
import { Button } from "@/components/ui/button";
import { useFoodIntolerances } from "@/hooks/use-food-intolerances";
import { pickText, useLocale } from "@/lib/i18n";
import { useSessionContext } from "@/lib/session";

/**
 * The dietary answer (#933). Data already given, usually on the invite form, is read
 * back to be confirmed or changed; after acceptance it can only be read (H7).
 */
export function DietaryStep(props: StepProps) {
  const { t } = useLocale();
  const { me } = useSessionContext();
  const answered = Boolean(me && (me.dietaryLocked || me.dietaryConfirmedAt));
  const [editing, setEditing] = useState(!answered);
  const [dirty, setDirty] = useState(false);
  const root = useFormSubmit(dirty);
  if (!me) return null;
  const later = (
    <StepAlternatives {...props} allowed={props.allowed.filter((a) => a === "defer")} />
  );
  return (
    <div ref={root}>
      {editing ? (
        <PersonalDetails
          part="dietary"
          onDirtyChange={setDirty}
          onSaved={() => props.decide("complete")}
          submitLabel={t("onboardingSaveAndContinue")}
          actions={
            answered ? (
              <Button type="button" variant="ghost" onClick={() => setEditing(false)}>
                {t("cancel")}
              </Button>
            ) : (
              later
            )
          }
        />
      ) : (
        <div className="space-y-6">
          <DietarySummary />
          {me.dietaryLocked && (
            <p className="text-muted-foreground flex items-start gap-1.5 text-sm text-pretty">
              <LockSimpleIcon aria-hidden="true" className="mt-0.5 size-3.5 shrink-0" />
              {t("onboardingDietaryLocked")}
            </p>
          )}
          <div className="flex flex-wrap items-center justify-end gap-2">
            {later}
            {!me.dietaryLocked && (
              <Button type="button" variant="outline" onClick={() => setEditing(true)}>
                {t("change")}
              </Button>
            )}
            <Button
              type="button"
              loading={props.pending}
              disabled={props.pending}
              onClick={() => props.decide("complete")}
            >
              {t(me.dietaryLocked ? "onboardingContinue" : "onboardingDietaryCorrect")}
            </Button>
          </div>
        </div>
      )}
    </div>
  );
}

function DietarySummary() {
  const { t, language } = useLocale();
  const { me } = useSessionContext();
  const dictionary = useFoodIntolerances();
  const notes = me?.foodIntoleranceNotes?.trim();
  const ids = me?.foodIntolerances ?? [];
  const names = ids.flatMap((id) => {
    const known = dictionary.intolerances.find((item) => item.id === id);
    return known ? [pickText(known.label, language)] : [];
  });
  return (
    <section
      aria-labelledby="onboarding-dietary-summary"
      className="rounded-surface space-y-3 border p-4"
    >
      <h2 id="onboarding-dietary-summary" className="type-label text-muted-foreground">
        {t("onboardingDietaryYours")}
      </h2>
      {dictionary.error && ids.length > 0 ? (
        <ContextualError message={t("couldNotLoadDictionary")} onRetry={dictionary.reload} />
      ) : null}
      {ids.length === 0 && !notes && <p className="font-medium">{t("onboardingDietaryNone")}</p>}
      {names.length > 0 && (
        <ul className="space-y-1 font-medium">
          {names.map((name) => (
            <li key={name}>{name}</li>
          ))}
        </ul>
      )}
      {notes && <p className="text-sm whitespace-pre-line wrap-anywhere">{notes}</p>}
    </section>
  );
}
