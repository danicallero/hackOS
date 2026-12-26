import type pg from "pg";
import { withTransaction } from "../../db/pool.js";
import { audit } from "../../lib/audit.js";
import { ConflictError, NotFoundError } from "../../runtime/errors.js";
import { type DrawOutcome, type DrawRequest, drawQueues } from "./draw.js";
import { enqueueQueueRepos, pairKey } from "./enqueue.js";
import { anyEvaluationStarted } from "./evaluation-lock.js";
import {
  assertQueueChallengeScope,
  assertQueueGroupScope,
  assertQueueRepoScopes,
} from "./fixture-scope.js";
import { writeQueueHistories } from "./history.js";
import { broadcastEntries } from "./internal.js";
import { compactQueueGroupPositions } from "./ordering.js";
import type { QueueEntryRow } from "./types.js";

/** The caller chose these teams, so they go to the end in the order given. */
async function enqueueChosenRepos(challengeId: number, actorId: number, repoIds: number[]) {
  let fixtureMarker: boolean | null = null;
  const outcomes = await withTransaction(async (client) => {
    // H54: the capability check alone would let caller-supplied ids write synthetic queue
    // graphs.
    fixtureMarker = await assertQueueChallengeScope(client, actorId, challengeId);
    await assertQueueRepoScopes(client, actorId, repoIds);
    return enqueueQueueRepos(
      client,
      actorId,
      repoIds.map((repoId) => ({ repoId, challengeId })),
    );
  });
  const entries = [...outcomes.values()].flatMap((outcome) => (outcome ? [outcome.entry] : []));
  await broadcastEntries(entries, fixtureMarker);
  return {
    inserted: entries.map((entry) => entry.id),
    alreadyQueued: repoIds.filter(
      (repoId, index) =>
        repoIds.indexOf(repoId) !== index || !outcomes.get(pairKey({ repoId, challengeId })),
    ),
  };
}

/** Without `repoIds`, draws the places of every submitted project of the challenge. */
export async function enqueueChallenge(
  challengeId: number,
  actorId: number,
  repoIds: number[] = [],
): Promise<{ inserted: number[]; alreadyQueued: number[] }> {
  if (repoIds.length > 0) return enqueueChosenRepos(challengeId, actorId, repoIds);
  const queueGroupId = await withTransaction(async (client) => {
    await assertQueueChallengeScope(client, actorId, challengeId);
    const { rows } = await client.query<{ queue_group_id: number }>(
      `SELECT queue_group_id FROM queue_group_challenges WHERE challenge_id = $1`,
      [challengeId],
    );
    return rows[0]!.queue_group_id;
  });
  const drawn = await drawAndAnnounce({ actorId, scope: { queueGroupId, challengeId } });
  return {
    inserted: [...drawn.outcomes.values()].flatMap((outcome) =>
      outcome ? [outcome.entry.id] : [],
    ),
    alreadyQueued: drawn.pairs
      .filter((pair) => !drawn.outcomes.get(pairKey(pair)))
      .map((pair) => pair.repoId),
  };
}

async function drawAndAnnounce(request: DrawRequest): Promise<DrawOutcome> {
  const drawn = await drawQueues(request);
  const entries = new Map(drawn.moved.map((entry) => [entry.id, entry]));
  for (const outcome of drawn.outcomes.values())
    if (outcome && !entries.has(outcome.entry.id)) entries.set(outcome.entry.id, outcome.entry);
  await broadcastEntries([...entries.values()], drawn.fixtureMarker);
  return drawn;
}

export interface GenerationResult {
  challenges: {
    challengeId: number;
    inserted: number;
    revived: number;
    alreadyQueued: number;
  }[];
  inserted: number;
  revived: number;
  alreadyQueued: number;
  /** Null when there was nobody new to place. */
  drawId: number | null;
}

async function generate(request: DrawRequest): Promise<GenerationResult> {
  const drawn = await drawAndAnnounce(request);
  const perChallenge = new Map(
    drawn.challengeIds.map((challengeId) => [
      challengeId,
      { challengeId, inserted: 0, revived: 0, alreadyQueued: 0 },
    ]),
  );
  const total = { inserted: 0, revived: 0, alreadyQueued: 0 };
  for (const pair of drawn.pairs) {
    const outcome = drawn.outcomes.get(pairKey(pair));
    const kind = !outcome ? "alreadyQueued" : outcome.revived ? "revived" : "inserted";
    total[kind] += 1;
    const tally = perChallenge.get(pair.challengeId);
    if (tally) tally[kind] += 1;
  }
  return { challenges: [...perChallenge.values()], ...total, drawId: drawn.drawId };
}

/** Repeated calls never move existing waiting, called or evaluated teams. */
export const enqueueQueueGroup = (queueGroupId: number, actorId: number) =>
  generate({ actorId, scope: { queueGroupId } });

export const generateAllQueues = (actorId: number) => generate({ actorId, scope: {} });

/** `drawId` is the draw the operator saw: of two operators, only the first one replaces it. */
export const redrawAllQueues = (actorId: number, drawId: number | null) =>
  generate({ actorId, scope: {}, redo: { drawId } });

/** The lock serializes generation and clearing. */
async function lockQueueGroup(
  client: pg.PoolClient,
  actorId: number,
  queueGroupId: number,
): Promise<boolean> {
  const group = await client.query(`SELECT id FROM queue_groups WHERE id = $1 FOR UPDATE`, [
    queueGroupId,
  ]);
  if (group.rowCount === 0) {
    throw new NotFoundError("Queue group not found", { queueGroupId });
  }
  return assertQueueGroupScope(client, actorId, queueGroupId);
}

export async function clearQueueGroup(
  queueGroupId: number,
  actorId: number,
): Promise<{ cleared: number }> {
  let scopedMarker: boolean | null = null;
  const result = await withTransaction(async (client) => {
    const fixtureMarker = await lockQueueGroup(client, actorId, queueGroupId);
    scopedMarker = fixtureMarker;
    const { rows: challenges } = await client.query(
      `SELECT challenge_id FROM queue_group_challenges WHERE queue_group_id = $1 ORDER BY challenge_id`,
      [queueGroupId],
    );
    const challengeIds = challenges.map((row: { challenge_id: number }) =>
      Number(row.challenge_id),
    );
    if (await anyEvaluationStarted(client, challengeIds)) {
      throw new ConflictError("Cannot clear a queue once a team has been evaluated", {
        queueGroupId,
      });
    }

    const entries = await client.query(
      `SELECT qe.* FROM queue_entries qe
        JOIN challenges c ON c.id = qe.challenge_id AND c.is_test_account = $2
        JOIN repos r ON r.id = qe.repo_id AND r.is_test_account = $2
        WHERE qe.challenge_id = ANY($1::int[]) AND qe.status IN ('waiting', 'called', 'in_room', 'presenting')
        ORDER BY qe.id FOR UPDATE OF qe`,
      [challengeIds, fixtureMarker],
    );
    const activeInRoom = (entries.rows as QueueEntryRow[]).find((entry) =>
      ["in_room", "presenting"].includes(entry.status),
    );
    if (activeInRoom) {
      throw new ConflictError("Cannot clear a queue while a team is in a room", {
        queueGroupId,
        entryId: activeInRoom.id,
      });
    }

    const previous = entries.rows as QueueEntryRow[];
    const cleared =
      previous.length === 0
        ? []
        : (
            await client.query<QueueEntryRow>(
              `UPDATE queue_entries
            SET status = 'cancelled', assigned_room_id = NULL,
                called_at = NULL, precalled_at = NULL
          WHERE id = ANY($1::int[]) RETURNING *`,
              [previous.map((entry) => entry.id)],
            )
          ).rows;
    const previousOrder = new Map(previous.map((entry, index) => [entry.id, index]));
    cleared.sort((a, b) => (previousOrder.get(a.id) ?? 0) - (previousOrder.get(b.id) ?? 0));
    await writeQueueHistories(
      client,
      previous.map((entry) => ({
        entryId: entry.id,
        actorId,
        previousStatus: entry.status,
        newStatus: "cancelled",
        action: "queue_clear",
      })),
    );
    if (challengeIds[0] !== undefined) await compactQueueGroupPositions(client, challengeIds[0]);
    await audit(client, {
      actorId,
      entityType: "queue_group",
      entityId: queueGroupId,
      action: "queue_group.clear",
      after: { cleared: cleared.length },
      source: "admin",
    });
    return cleared;
  });

  await broadcastEntries(result, scopedMarker);
  return { cleared: result.length };
}
