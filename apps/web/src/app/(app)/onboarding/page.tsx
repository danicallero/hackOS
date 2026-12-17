import { Suspense } from "react";
import { JourneyLoading } from "@/components/onboarding/journey/journey-stage";
import { OnboardingFlow } from "@/components/onboarding/onboarding-flow";

export default function OnboardingPage() {
  return (
    <div data-immersive-page="">
      <Suspense fallback={<JourneyLoading />}>
        <OnboardingFlow />
      </Suspense>
    </div>
  );
}
