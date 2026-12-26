import { withTransaction } from "../../db/pool.js";
import { isSyntheticOperator } from "../../lib/fixture-subject-scope.js";
import type { StoredDraw } from "./draw.js";
import { loadDrawState } from "./draw-state.js";

const MINUTE = 60_000;

/** H29: how the last draw went, for the operator to keep it or draw again. */
export async function lastDrawReport(actorId: number) {
  return withTransaction(
    async (client) => {
      const state = await loadDrawState(client, await isSyntheticOperator(client, actorId), {});
      const teamsWaiting = state.input.queues.some((queue) => queue.placed.length > 0);
      const canRedraw = teamsWaiting && !state.judgingStarted;
      if (state.lastDrawId === null || !(teamsWaiting || state.judgingStarted))
        return { canRedraw, draw: null };
      const { rows } = await client.query<{ drawn_at: Date; drawn_by: string; stored: StoredDraw }>(
        `SELECT log.created_at AS drawn_at, concat_ws(' ', u.name, u.surname) AS drawn_by,
                log.after AS stored
           FROM audit_log log LEFT JOIN users u ON u.id = log.actor_id
          WHERE log.id = $1`,
        [state.lastDrawId],
      );
      const { drawn_at: drawnAt, drawn_by: drawnBy, stored } = rows[0]!;
      const { queues, ...figures } = stored.summary;
      const names = await client.query<{ id: number; display_name: string }>(
        `SELECT id, display_name FROM queue_groups WHERE id = ANY($1::int[]) ORDER BY display_name, id`,
        [queues.map((queue) => queue.id)],
      );
      return {
        canRedraw,
        draw: {
          id: state.lastDrawId,
          drawnAt: drawnAt.toISOString(),
          drawnBy: drawnBy || null,
          ...figures,
          queues: names.rows.flatMap(({ id, display_name: name }) =>
            queues
              .filter((queue) => queue.id === id && queue.teams > 0)
              .map(({ teams, finish }) => ({
                queueGroupId: id,
                name,
                teams,
                minutes: finish,
                finishesAt: stored.scheduled
                  ? new Date(new Date(stored.startsAt).getTime() + finish * MINUTE).toISOString()
                  : null,
              })),
          ),
        },
      };
    },
    { snapshotRead: true },
  );
}
