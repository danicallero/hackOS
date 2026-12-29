"use client";

import { useEffect } from "react";

/** The worker looks every 5 seconds, so before that there is nothing new to read. */
export const SCHEDULE_LOOK_MS = 6_000;
/** A longer timer would fire at once. */
const LONGEST_TIMER_MS = 2 ** 31 - 1;

/** Reads the delivery again when the time `at` comes, until it says what came of it. */
export function useScheduleWatch(at: string | undefined, onDue: () => void): void {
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
