import { JourneyLoading } from "@/components/onboarding/journey/journey-stage";

/** The route's own frame: the app's skeleton would show the sidebar the journey then hides. */
export default function Loading() {
  return (
    <div data-immersive-page="">
      <JourneyLoading />
    </div>
  );
}
