import { useCallback, useEffect, useState } from "react";
import { type CoachMarkName, hasSeenCoachMark, markCoachMarkSeen } from "@/lib/coach-mark";

/** Whether this device has shown the hint: null until storage answers, seen when it cannot. */
export function useCoachMarkSeen(name: CoachMarkName, userId: number | null | undefined) {
  const [seen, setSeen] = useState<boolean | null>(null);

  useEffect(() => {
    if (userId == null) return;
    let cancelled = false;
    void hasSeenCoachMark(name)
      .then((value) => !cancelled && setSeen(value))
      .catch(() => !cancelled && setSeen(true));
    return () => {
      cancelled = true;
    };
  }, [name, userId]);

  const markSeen = useCallback(() => {
    setSeen(true);
    void markCoachMarkSeen(name).catch(() => undefined);
  }, [name]);

  return { seen, markSeen };
}
