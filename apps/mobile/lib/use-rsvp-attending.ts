import { useCallback, useEffect, useState } from "react";
import { apiFetch } from "@/lib/api";

type RsvpSettings = { enabled: boolean; counts: { attending: number } | null };

/**
 * H59: how many said yes to an activity's RSVP, for schedule managers. `count` is null while
 * unknown and when the activity asks no RSVP. A new `revision` re-reads it.
 */
export function useRsvpAttending(scheduleId: string, enabled: boolean, revision: unknown) {
  const [count, setCount] = useState<number | null>(null);
  const [error, setError] = useState<Error | null>(null);

  const load = useCallback(async () => {
    try {
      const settings = await apiFetch<RsvpSettings>(`/api/schedule/${scheduleId}/rsvp`);
      setCount(settings.enabled ? (settings.counts?.attending ?? null) : null);
      setError(null);
    } catch (cause) {
      setError(cause instanceof Error ? cause : new Error(String(cause)));
    }
  }, [scheduleId]);

  useEffect(() => {
    void revision;
    if (enabled) void load();
    else {
      setCount(null);
      setError(null);
    }
  }, [enabled, load, revision]);

  return { count, error, load };
}
