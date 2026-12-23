"use client";

import { EditionNotice, useClosedEdition } from "@/components/layout/edition-notice";
import { VerificationBanner } from "@/components/layout/verification-banner";
import { OnboardingBanner } from "@/components/onboarding/onboarding-banner";
import { useMe } from "@/lib/session";

/** One notice at a time, the one that blocks most first: email, closed edition, pending setup. */
export function ShellNotice() {
  const me = useMe();
  const closedEdition = useClosedEdition();
  if (me && !me.emailVerified) return <VerificationBanner />;
  if (closedEdition) return <EditionNotice />;
  return <OnboardingBanner />;
}
