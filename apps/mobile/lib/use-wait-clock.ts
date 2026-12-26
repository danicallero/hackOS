import type { WaitClock } from "@hackos/shared/queue-ladder";
import { useEffect, useState } from "react";
import { formatEventTime, useEventTimeZone } from "./event-time";
import { useLocale } from "./i18n";

const TICK_MS = 30_000;

/** H29, H38: keeps a queue's wait counting down between reads. */
export function useWaitClock(): WaitClock {
  const { language } = useLocale();
  const timeZone = useEventTimeZone();
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), TICK_MS);
    return () => clearInterval(timer);
  }, []);
  return {
    now,
    clock: (at) => formatEventTime(at, language, { hour: "2-digit", minute: "2-digit" }, timeZone),
  };
}
