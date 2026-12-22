import { useFocusEffect } from "expo-router";
import { useCallback, useEffect, useRef, useState } from "react";
import type { PresenceTimeline } from "@/components/presence-management";
import { apiFetch } from "@/lib/api";
import {
  detectPresenceDivergence,
  guaranteedMinutesTotal,
  type PresenceDivergence,
} from "@/lib/presence-timeline";

/**
 * Loads the presence timeline for the profile screen's register (H24): the
 * server's last door log (so the register can derive its direction from
 * ground truth) and the guaranteed-hours total shown under the register
 * buttons.
 */
export function usePresenceSummary({
  userId,
  enabled,
  refreshKey,
  onDoorState,
  onDivergence,
}: {
  userId: number;
  /** The timeline needs `presence:scan` or `logistics:stats` (H8). */
  enabled: boolean;
  refreshKey?: string;
  /** Reports the server's last door log so the register can derive its direction from ground truth. */
  onDoorState?: (state: { kind: "in" | "out"; at: string } | null) => void;
  /** Reports when the door-only register's suggestion diverges from what activity signals show. */
  onDivergence?: (divergence: PresenceDivergence) => void;
}) {
  const [timeline, setTimeline] = useState<PresenceTimeline | null>(null);

  const [error, setError] = useState<Error | null>(null);
  const requestRef = useRef(0);
  const load = useCallback(async () => {
    const request = ++requestRef.current;
    setError(null);
    if (!enabled) return;
    try {
      const next = await apiFetch<PresenceTimeline>(`/api/presence/timeline/${userId}`);
      if (request !== requestRef.current) return;
      setTimeline(next);
      const lastDoor = [...next.signals].reverse().find((signal) => signal.source === "door");
      const doorState = lastDoor
        ? { kind: lastDoor.kind as "in" | "out", at: lastDoor.occurredAt }
        : null;
      onDoorState?.(doorState);
      onDivergence?.(
        detectPresenceDivergence(next.windows, doorState?.kind === "in" ? "out" : "in"),
      );
    } catch (cause) {
      if (request !== requestRef.current) return;
      setError(cause instanceof Error ? cause : new Error(String(cause)));
    }
  }, [enabled, onDoorState, onDivergence, userId]);

  useEffect(() => {
    void refreshKey;
    void load();
  }, [load, refreshKey]);

  // The profile screen stays mounted while "Add event" (a separate pushed
  // screen) saves a signal — reload on focus so returning here doesn't show
  // a stale guaranteed-hours stat or an already-resolved divergence.
  useFocusEffect(
    useCallback(() => {
      void load();
    }, [load]),
  );

  return {
    error,
    refresh: load,
    timeline,
    guaranteedMinutes: guaranteedMinutesTotal(timeline?.windows ?? []),
  };
}
