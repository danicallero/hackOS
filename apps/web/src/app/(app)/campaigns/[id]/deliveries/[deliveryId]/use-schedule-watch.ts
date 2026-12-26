"use client";

import type { CampaignDelivery } from "@hackos/shared/campaigns";
import { useEffect } from "react";
import { waitingSchedule } from "@/lib/campaign-schedule";

/** The worker looks every 5 seconds, so before that there is nothing new to read. */
export const SCHEDULE_LOOK_MS = 6_000;
/** A longer timer would fire at once. */
const LONGEST_TIMER_MS = 2 ** 31 - 1;

/** Reads the delivery again when its time comes, until it says what came of it. */
export function useScheduleWatch(delivery: CampaignDelivery, onDue: () => void): void {
  const at = waitingSchedule(delivery)?.schedule.at;
  useEffect(() => {
    if (!at) return;
    let timer: ReturnType<typeof setTimeout>;
    const look = () => {
      const wait = Math.max(Date.parse(at) - Date.now(), 0) + SCHEDULE_LOOK_MS;
      timer = setTimeout(
        () => {
          if (Date.now() >= Date.parse(at) && !document.hidden) onDue();
          look();
        },
        Math.min(wait, LONGEST_TIMER_MS),
      );
    };
    look();
    return () => clearTimeout(timer);
  }, [at, onDue]);
}
