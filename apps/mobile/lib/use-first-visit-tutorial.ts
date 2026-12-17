import { useCallback, useEffect, useState } from "react";
import type { CoachMarkName } from "@/lib/coach-mark";
import { useLaunchPromptsSettled } from "@/lib/notification-permission-gate";
import { useCoachMarkSeen } from "@/lib/use-coach-mark-seen";

/** Lets the screen's own transition, or a route pushed on top of it, go first. */
export const TUTORIAL_SETTLE_MS = 600;

/**
 * A tutorial that opens by itself once per install, like the coach marks. It only counts as seen
 * when the person skips or finishes it, so one that had to give way returns on a later visit.
 */
export function useFirstVisitTutorial({
  name,
  userId,
  ready,
  interrupted,
}: {
  name: CoachMarkName;
  userId: number | null | undefined;
  /** The screen shows what the tutorial explains. */
  ready: boolean;
  /** Another overlay, a scan or another screen has the person's attention. */
  interrupted: boolean;
}) {
  const { seen, markSeen } = useCoachMarkSeen(name, userId);
  const launchPromptsSettled = useLaunchPromptsSettled();
  const [open, setOpen] = useState(false);

  const due = ready && !interrupted && launchPromptsSettled && seen === false;
  useEffect(() => {
    if (!due) return;
    const timer = setTimeout(() => setOpen(true), TUTORIAL_SETTLE_MS);
    return () => clearTimeout(timer);
  }, [due]);
  useEffect(() => {
    if (interrupted) setOpen(false);
  }, [interrupted]);

  const show = useCallback(() => setOpen(true), []);
  const dismiss = useCallback(() => {
    setOpen(false);
    markSeen();
  }, [markSeen]);

  return { visible: open && !interrupted, show, dismiss };
}
