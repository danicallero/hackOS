import { useEffect, useRef, useState } from "react";
import {
  type LocalOnboarding,
  type OnboardingJourney,
  readLocalOnboarding,
  readOnboarding,
} from "./onboarding-journey";

/**
 * H4, H59: the journey as last read, `null` until then. It is read again each time the app comes
 * to the front, which picks up an activity offered since and retries a failed read. Never on a
 * profile refresh: saving an answer must not open the journey over the page it was given on.
 */
export function useOnboardingJourney({
  userId,
  enabled,
  foreground,
}: {
  userId: number | undefined;
  enabled: boolean;
  foreground: boolean;
}): { journey: OnboardingJourney | "failed" | null; local: LocalOnboarding | null } {
  const [journey, setJourney] = useState<OnboardingJourney | "failed" | null>(null);
  const [local, setLocal] = useState<LocalOnboarding | null>(null);
  const settled = useRef(false);

  useEffect(() => {
    if (!enabled || userId === undefined || (settled.current && !foreground)) return;
    let active = true;
    Promise.all([readOnboarding(), readLocalOnboarding(userId)])
      .then(([next, answers]) => {
        if (!active) return;
        setLocal(answers);
        setJourney(next);
      })
      .catch(() => active && setJourney((current) => current ?? "failed"))
      .finally(() => {
        settled.current ||= active;
      });
    return () => {
      active = false;
    };
  }, [enabled, userId, foreground]);

  return { journey, local };
}
