"use client";

import { LockSimpleIcon } from "@phosphor-icons/react/dist/csr/LockSimple";
import { useState } from "react";
import { ContextualError } from "@/components/common/contextual-error";
import { JourneyDock } from "@/components/journey/journey-dock";
import { JourneyCard } from "@/components/journey/journey-stage";
import { type StepProps, useFormSubmit } from "@/components/onboarding/onboarding-steps";
import { PersonalDetails } from "@/components/profile/personal-details";
import { useFoodIntolerances } from "@/hooks/use-food-intolerances";
import { apiErrorText } from "@/lib/api-error-text";
import { pickText, useLocale } from "@/lib/i18n";
import { useSessionContext } from "@/lib/session";

/** #933. After acceptance it is read-only (H7). */
export function DietaryStep(props: StepProps) {
  const { t } = useLocale();
  const { me } = useSessionContext();
  const answered = Boolean(me && (me.dietaryLocked || me.dietaryConfirmedAt));
  const [editing, setEditing] = useState(!answered);
  const [dirty, setDirty] = useState(false);
  const root = useFormSubmit(dirty);
  if (!me) return null;
  return (
    <div ref={root}>
      {editing ? (
        <PersonalDetails
          part="dietary"
          onDirtyChange={setDirty}
          onSaved={() => props.decide("complete")}
          submitLabel={t("onboardingContinue")}
          onCancel={answered ? () => setEditing(false) : undefined}
        />
      ) : (
        <div className="space-y-(--space-within-section)">
          <DietarySummary />
          {me.dietaryLocked && (
            <p className="text-muted-foreground flex items-start gap-(--space-related) text-sm text-pretty">
              <LockSimpleIcon aria-hidden="true" className="mt-0.5 size-3.5 shrink-0" />
              {t("onboardingDietaryLocked")}
            </p>
          )}
          <JourneyDock
            pending={props.pending}
            secondary={
              me.dietaryLocked
                ? undefined
                : { label: t("onboardingDietaryChange"), onClick: () => setEditing(true) }
            }
            primary={{
              label: t("onboardingContinue"),
              onClick: () => props.decide("complete"),
            }}
          />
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
    <JourneyCard role="group" aria-labelledby="onboarding-dietary-summary" className="space-y-3">
      <h2 id="onboarding-dietary-summary" className="type-label text-muted-foreground">
        {t("onboardingDietaryYours")}
      </h2>
      {dictionary.error && ids.length > 0 ? (
        <ContextualError
          message={apiErrorText(dictionary.error, t, t("couldNotLoadDictionary"))}
          error={dictionary.error}
          onRetry={dictionary.reload}
        />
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
    </JourneyCard>
  );
}
