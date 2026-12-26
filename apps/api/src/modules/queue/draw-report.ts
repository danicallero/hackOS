import { paceFigures } from "@hackos/shared/queue-estimate";
import { type Queryable, withTransaction } from "../../db/pool.js";
import { isSyntheticOperator } from "../../lib/fixture-subject-scope.js";
import type { StoredDraw } from "./draw.js";
import { type DrawState, loadDrawState } from "./draw-state.js";
import { type QueueEstimate, readQueueEstimates } from "./estimates.js";
import { countPendingTeams } from "./reads.js";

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
      const { queues: _planned, ...figures } = stored.summary;
      return {
        canRedraw,
        draw: {
          id: state.lastDrawId,
          drawnAt: drawnAt.toISOString(),
          drawnBy: drawnBy || null,
          ...figures,
          queues: await expectedEnds(client, state),
        },
      };
    },
    { snapshotRead: true },
  );
}

/** H39: the estimate the judging desk shows, so both screens give the same time. */
async function expectedEnds(client: Queryable, state: DrawState) {
  const estimates = await readQueueEstimates(
    client,
    state.targets.map((group) => group.id),
  );
  const queues = [];
  for (const group of state.targets) {
    const teams = await countPendingTeams(client, group.challengeIds, state.fixtureMarker);
    if (teams === 0) continue;
    const { queue, timing } = estimates.get(group.id) as QueueEstimate;
    const { requiredMinutes } = paceFigures(queue, {
      pendingTeams: teams,
      remainingMinutes: null,
      targetMinutes: timing.targetMinutes,
    });
    const opensIn = queue.startsInMinutes;
    queues.push({
      queueGroupId: group.id,
      teams,
      minutes: Math.round(requiredMinutes - (opensIn ?? 0)),
      finishesAt:
        opensIn === null
          ? null
          : new Date(state.now.getTime() + requiredMinutes * MINUTE).toISOString(),
    });
  }
  return queues;
}
