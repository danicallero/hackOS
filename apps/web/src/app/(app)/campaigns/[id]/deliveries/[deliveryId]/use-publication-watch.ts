"use client";

import type { CampaignPublication } from "@hackos/shared/campaigns";
import { useEffect } from "react";
import { useScheduleWatch } from "./use-schedule-watch";

export const PUBLISHING_LOOK_MS = 5_000;
/** The network is slower, and hackOS asks after a minute, also for one in doubt. */
export const ACCEPTED_LOOK_MS = 20_000;

function lookEvery(publication: CampaignPublication | null): number | null {
  if (publication?.status === "accepted" || publication?.status === "unknown") {
    return ACCEPTED_LOOK_MS;
  }
  if (publication?.correction?.isConfirmed === null) return PUBLISHING_LOOK_MS;
  const goesAtOnce = publication?.status === "scheduled" && !publication.schedule;
  return goesAtOnce || publication?.status === "publishing" ? PUBLISHING_LOOK_MS : null;
}

/** Reads the delivery again while its post, or a correction of it, is on its way. */
export function usePublicationWatch(
  publication: CampaignPublication | null,
  onDue: () => void,
): void {
  useScheduleWatch(
    publication?.status === "scheduled" ? publication.schedule?.at : undefined,
    onDue,
  );
  const every = lookEvery(publication);
  useEffect(() => {
    if (every === null) return;
    const timer = setInterval(() => {
      if (!document.hidden) onDue();
    }, every);
    return () => clearInterval(timer);
  }, [every, onDue]);
}
