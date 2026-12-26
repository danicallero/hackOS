"use client";

import type { WaitClock } from "@hackos/shared/queue-ladder";
import { useNow } from "@/hooks/use-now";
import { formatEventDate } from "@/lib/datetime";
import { useEventTimeZone } from "@/lib/event-time";
import { useLocale } from "@/lib/i18n";

const TICK_MS = 30_000;

/** H29, H38: keeps a queue's wait counting down between reads. */
export function useWaitClock(): WaitClock {
  const { language } = useLocale();
  const timeZone = useEventTimeZone();
  return { now: useNow(TICK_MS), clock: (at) => formatEventDate(at, language, "clock", timeZone) };
}
