"use client";

import { useState } from "react";
import { CateringRsvpSection } from "@/components/onboarding/catering-rsvp";
import {
  type StepProps,
  skipActions,
  useFormSubmit,
} from "@/components/onboarding/onboarding-steps";
import { useLocale } from "@/lib/i18n";
import { useSessionContext } from "@/lib/session";

/**
 * The RSVP step: the same attendee editor as My profile with one primary action,
 * which saves and completes the step. The server lists it while any answer can still
 * change (a participant is never offered a meal), so there is no client-side kind logic.
 */
export function RsvpStep(props: StepProps) {
  const { t } = useLocale();
  const { me } = useSessionContext();
  const [dirty, setDirty] = useState(false);
  const root = useFormSubmit(dirty);
  if (!me) return null;
  return (
    <div ref={root}>
      <CateringRsvpSection
        userId={me.id}
        onSaved={() => props.decide("complete")}
        onDirtyChange={setDirty}
        guided={{
          submitLabel: t("onboardingSaveAndContinue"),
          alternatives: skipActions(props, t),
        }}
      />
    </div>
  );
}
