import type { HiddenPlaces } from "@hackos/shared/queue-ladder";
import type { Queryable } from "../../db/pool.js";

/**
 * H29, H38: queues are prepared before the judging and teams only see them once it starts. This is
 * the one place that decides it; every read that reaches a participant or a public screen asks here.
 */
export interface Places {
  /** Null once everybody can see them. */
  hidden: HiddenPlaces | null;
  /** The only edition the judging hours are about: the places of the others are history. */
  event: string;
}

/**
 * Without a start the pump may call at any time, so the first call of a real team opens the places,
 * and clearing the queue after a rehearsal closes them again.
 */
export async function readPlaces(db: Queryable): Promise<Places> {
  const { rows } = await db.query<{ event: string; starts_at: Date | null; shown: boolean }>(
    `SELECT live.event, qs.schedule_start_at AS starts_at,
            CASE
              WHEN EXISTS (SELECT 1 FROM editions
                            WHERE event_key = live.event AND status = 'closed') THEN true
              WHEN qs.schedule_start_at IS NOT NULL THEN qs.schedule_start_at <= now()
              ELSE EXISTS (
                SELECT 1
                  FROM queue_entries qe
                  JOIN repos team ON team.id = qe.repo_id AND NOT team.is_test_account
                  JOIN queue_history called ON called.queue_entry_id = qe.id
                                           AND called.new_status = 'called'
                 WHERE qe.event_key = live.event
                   AND NOT EXISTS (SELECT 1 FROM queue_history cleared
                                    WHERE cleared.queue_entry_id = qe.id AND cleared.id > called.id
                                      AND cleared.action = 'queue_clear'))
            END AS shown
       FROM (SELECT COALESCE((SELECT event_key FROM event_config WHERE id = 1), 'default') AS event) live
       LEFT JOIN queue_settings qs ON qs.id = 1`,
  );
  const { event, starts_at: startsAt, shown } = rows[0]!;
  return { event, hidden: shown ? null : { startsAt: startsAt?.toISOString() ?? null } };
}

/** A called team always sees its call. Review accounts (H54) have no judging hours to wait for. */
export const hidesPlace = (
  { hidden, event }: Places,
  entry: { status: string | null; eventKey: string; synthetic: boolean },
): HiddenPlaces | null =>
  entry.status === "waiting" && entry.eventKey === event && !entry.synthetic ? hidden : null;
