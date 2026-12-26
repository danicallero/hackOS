import { type DrawInput, type DrawSummary, playOrder } from "@hackos/shared/queue-draw";
import { type Queryable, withTransaction } from "../../db/pool.js";
import { isSyntheticOperator } from "../../lib/fixture-subject-scope.js";
import { inputOfStoredDraw, type StoredDraw } from "./draw.js";
import { type DrawState, loadDrawState } from "./draw-state.js";
import { queuePlan } from "./queue-plan.js";

type LoggedDraw = { drawn_at: Date; drawn_by: string; stored: StoredDraw };

async function readDraw(client: Queryable, drawId: number): Promise<LoggedDraw> {
  const { rows } = await client.query<LoggedDraw>(
    `SELECT log.created_at AS drawn_at, concat_ws(' ', u.name, u.surname) AS drawn_by,
            log.after AS stored
       FROM audit_log log LEFT JOIN users u ON u.id = log.actor_id
      WHERE log.id = $1`,
    [drawId],
  );
  return rows[0]!;
}

const paceOf = ({ queues }: Pick<DrawInput, "queues">) =>
  new Map(queues.map((queue) => [queue.id, `${queue.rooms} ${queue.cycleMinutes}`]));

function sameRoomsAndTimes(drawn: Pick<DrawInput, "queues">, now: DrawInput): boolean {
  const before = paceOf(drawn);
  return [...paceOf(now)].every(([id, pace]) => before.get(id) === pace);
}

/** The places as they are, with the rooms and times of now and the hours each team chose. */
function summaryNow(stored: StoredDraw, { input }: DrawState): DrawSummary {
  const chosen = new Map(
    inputOfStoredDraw(stored).teams.map((team) => [team.id, team.firstWithin]),
  );
  return playOrder(
    {
      ...input,
      queues: input.queues.map((queue) => ({ ...queue, toPlace: [] })),
      teams: input.teams.map((team) => ({
        ...team,
        firstWithin: chosen.get(team.id) ?? team.firstWithin,
      })),
    },
    new Map(),
    { skipResting: true },
  ).summary;
}

/** H29: how the last draw went, for the operator to keep it or draw again. */
export async function lastDrawReport(actorId: number) {
  return withTransaction(
    async (client) => {
      const state = await loadDrawState(client, await isSyntheticOperator(client, actorId), {});
      const teamsWaiting = state.input.queues.some((queue) => queue.placed.length > 0);
      const canRedraw = teamsWaiting && !state.judgingStarted;
      const planned = await queuePlan(client, state);
      const plan = state.judgingStarted ? null : planned;
      if (state.lastDrawId === null || !(teamsWaiting || state.judgingStarted))
        return { canRedraw, plan, draw: null };
      const {
        drawn_at: drawnAt,
        drawn_by: drawnBy,
        stored,
      } = await readDraw(client, state.lastDrawId);
      // Once a team is called the places are fixed, so the figures stay those of the draw.
      const outdated = canRedraw && !sameRoomsAndTimes(stored.input, state.input);
      const { queues: _planned, ...figures } = outdated
        ? summaryNow(stored, state)
        : stored.summary;
      return {
        canRedraw,
        plan,
        draw: {
          id: state.lastDrawId,
          drawnAt: drawnAt.toISOString(),
          drawnBy: drawnBy || null,
          ...figures,
          outdated,
          // For the tabs opened before `plan` existed.
          queues: planned.queues,
        },
      };
    },
    { snapshotRead: true },
  );
}
