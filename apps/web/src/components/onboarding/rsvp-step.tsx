"use client";

import { useState } from "react";
import { JourneyPage } from "@/components/journey/journey-stage";
import { CateringRsvpSection } from "@/components/onboarding/catering-rsvp";
import { type StepProps, useFormSubmit } from "@/components/onboarding/onboarding-steps";
import { useLocale } from "@/lib/i18n";
import { useSessionContext } from "@/lib/session";

/**
 * The server lists the step only while an answer can still change, so there is no client-side kind
 * logic.
 */
export function RsvpStep(props: StepProps) {
  const { t } = useLocale();
  const { me } = useSessionContext();
  const [dirty, setDirty] = useState(false);
  const root = useFormSubmit(dirty);
  if (!me) return null;
  return (
    <JourneyPage title={t("rsvpQuestion")} lead={t("onboardingLeadRsvp")}>
      <div ref={root}>
        <CateringRsvpSection
          userId={me.id}
          onSaved={() => props.decide("complete")}
          onDirtyChange={setDirty}
          guided={{ submitLabel: t("onboardingContinue") }}
        />
      </div>
    </JourneyPage>
  );
}
