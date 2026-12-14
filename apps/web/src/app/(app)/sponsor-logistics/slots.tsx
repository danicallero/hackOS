"use client";

import { PublicScheduleView } from "@/components/public/public-schedule-view";
import ChallengesPage from "../challenges/page";
import SponsorMerchPage from "../sponsor-merch/page";

/**
 * Hosts the standalone pages as tab content. Their title repeats the tab's
 * name, so it is kept for assistive technology only.
 */
function EmbeddedPage({ children }: { children: React.ReactNode }) {
  // A header left with nothing but the hidden title must not hold its row open.
  return <div className="[&_h1]:sr-only [&_header:not(:has(button,a))]:sr-only">{children}</div>;
}

export function MerchSlot() {
  return (
    <EmbeddedPage>
      <SponsorMerchPage />
    </EmbeddedPage>
  );
}

export function ChallengesSlot() {
  return (
    <EmbeddedPage>
      <ChallengesPage />
    </EmbeddedPage>
  );
}

export function ScheduleSlot() {
  return (
    <EmbeddedPage>
      <PublicScheduleView />
    </EmbeddedPage>
  );
}
