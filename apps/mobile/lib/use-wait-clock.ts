import type { WaitClock } from "@hackos/shared/queue-ladder";
import { formatEventTime, useEventTimeZone } from "./event-time";
import { useLocale } from "./i18n";
import { useClock } from "./use-clock";

const TICK_MS = 30_000;

/** H29, H38: keeps a queue's wait counting down between reads. */
export function useWaitClock(): WaitClock {
  const { language } = useLocale();
  const timeZone = useEventTimeZone();
  const now = useClock(TICK_MS);
  return {
    now,
    clock: (at) => formatEventTime(at, language, { hour: "2-digit", minute: "2-digit" }, timeZone),
  };
}
