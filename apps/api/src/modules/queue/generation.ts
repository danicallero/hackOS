import type pg from "pg";

import { withTransaction } from "../../db/pool.js";

import { audit, auditMany } from "../../lib/audit.js";

import { ConflictError, NotFoundError } from "../../lib/errors.js";

import { anyEvaluationStarted } from "./evaluation-lock.js";

import {
  assertQueueChallengeScope,
  assertQueueGroupScope,
  assertQueueRepoScopes,
} from "./fixture-scope.js";

import { writeQueueHistories } from "./history.js";
import { broadcastEntries } from "./internal.js";
import { compactQueueGroupPositions, nextBottomPosition } from "./ordering.js";
import type { QueueEntryRow } from "./types.js";

// ── enqueue (admin) ──────────────────────────────────────────────────────────

type QueueGenerationOutcome = {
  entry: QueueEntryRow;
  inserted: boolean;
  revived: boolean;
};

type PresentationTimingPreference = "no_preference" | "early" | "middle" | "late";

/**
 * A project's timing is a best-effort input only while a queue is first
 * populated.  Once it has entries, their order is operational state: a later
 * generation must append/revive without moving a team an operator has already
 * ordered. Inheriting a planning preference remains the projects boundary (#854).
 */
async function presentationTimingPreferences(
  client: pg.PoolClient,
  repoIds: number[],
): Promise<Map<number, PresentationTimingPreference>> {
  if (repoIds.length === 0) return new Map();
  const { rows } = await client.query(
    `SELECT id, presentation_timing_preference
       FROM repos
      WHERE id = ANY($1::int[])`,
    [repoIds],
  );
  return new Map(
    rows.map(
      (row: { id: number; presentation_timing_preference: PresentationTimingPreference }) => [
        Number(row.id),
        row.presentation_timing_preference,
      ],
    ),
  );
}

/**
 * Preserve the default generation order for teams without a preference, while
 * placing opted-in teams near the beginning, midpoint, or end of a fresh
 * queue. Stable ties deliberately make this a soft preference rather than a
 * scheduling promise.
 */
function orderInitialQueueRepos(
  repoIds: number[],
  preferences: Map<number, PresentationTimingPreference>,
): number[] {
  const lastIndex = Math.max(repoIds.length - 1, 0);
  return repoIds
    .map((repoId, index) => {
      const preference = preferences.get(repoId) ?? "no_preference";
      const target =
        preference === "early"
          ? -1
          : preference === "middle"
            ? lastIndex / 2
            : preference === "late"
              ? lastIndex + 1
              : index;
      return { repoId, index, target };
    })
    .sort((left, right) => left.target - right.target || left.index - right.index)
    .map(({ repoId }) => repoId);
}

type GenerationPair = { repoId: number; challengeId: number };
const pairKey = ({ repoId, challengeId }: GenerationPair) => `${challengeId}:${repoId}`;

/** Entries share one queue group; preserve the caller's candidate order while appending. */
async function enqueueQueueRepos(
  client: pg.PoolClient,
  actorId: number,
  pairs: GenerationPair[],
): Promise<Map<string, QueueGenerationOutcome | null>> {
  const outcomes = new Map<string, QueueGenerationOutcome | null>();
  const uniquePairs = pairs.filter((pair) => {
    const key = pairKey(pair);
    if (outcomes.has(key)) return false;
    outcomes.set(key, null);
    return true;
  });
  if (uniquePairs.length === 0) return outcomes;
  const challengeIds = uniquePairs.map((pair) => pair.challengeId);
  const repoIds = uniquePairs.map((pair) => pair.repoId);
  const { rows: existing } = await client.query<QueueEntryRow>(
    `SELECT qe.* FROM queue_entries qe
      JOIN unnest($1::int[], $2::int[]) AS wanted(challenge_id, repo_id)
        ON wanted.challenge_id = qe.challenge_id AND wanted.repo_id = qe.repo_id
      ORDER BY qe.id FOR UPDATE OF qe`,
    [challengeIds, repoIds],
  );
  const existingByPair = new Map(
    existing.map((entry) => [
      pairKey({ challengeId: entry.challenge_id, repoId: entry.repo_id }),
      entry,
    ]),
  );
  const cancelledIds = existing
    .filter((entry) => entry.status === "cancelled")
    .map((entry) => entry.id);
  const lastActions =
    cancelledIds.length === 0
      ? []
      : (
          await client.query<{ queue_entry_id: number; action: string }>(
            `SELECT DISTINCT ON (queue_entry_id) queue_entry_id, action FROM queue_history
      WHERE queue_entry_id = ANY($1::int[]) ORDER BY queue_entry_id, id DESC`,
            [cancelledIds],
          )
        ).rows;
  const lastActionById = new Map(lastActions.map((row) => [row.queue_entry_id, row.action]));
  const actionable = uniquePairs.filter((pair) => {
    const entry = existingByPair.get(pairKey(pair));
    return (
      !entry || (entry.status === "cancelled" && lastActionById.get(entry.id) === "queue_clear")
    );
  });
  if (actionable.length === 0) return outcomes;
  const representative = actionable[0]!.challengeId;
  await compactQueueGroupPositions(client, representative);
  const start = await nextBottomPosition(client, representative);
  const positions = new Map(actionable.map((pair, index) => [pairKey(pair), start + index]));
  const toRevive = actionable.filter((pair) => existingByPair.has(pairKey(pair)));
  const toInsert = actionable.filter((pair) => !existingByPair.has(pairKey(pair)));
  const changed: QueueEntryRow[] = [];
  if (toRevive.length > 0) {
    const revived = await client.query<QueueEntryRow>(
      `UPDATE queue_entries qe
          SET status = 'waiting', position = target.position, assigned_room_id = NULL,
              called_at = NULL, presentation_started_at = NULL, presentation_paused_at = NULL,
              presentation_paused_seconds = 0, presentation_total_seconds = NULL,
              room_entered_at = NULL, completed_at = NULL, precalled_at = NULL
         FROM unnest($1::int[], $2::int[]) AS target(id, position)
        WHERE qe.id = target.id RETURNING qe.*`,
      [
        toRevive.map((pair) => existingByPair.get(pairKey(pair))!.id),
        toRevive.map((pair) => positions.get(pairKey(pair))),
      ],
    );
    changed.push(...revived.rows);
  }
  if (toInsert.length > 0) {
    const inserted = await client.query<QueueEntryRow>(
      `INSERT INTO queue_entries (challenge_id, repo_id, status, position)
       SELECT challenge_id, repo_id, 'waiting', position
         FROM unnest($1::int[], $2::int[], $3::int[]) AS wanted(challenge_id, repo_id, position)
       RETURNING *`,
      [
        toInsert.map((pair) => pair.challengeId),
        toInsert.map((pair) => pair.repoId),
        toInsert.map((pair) => positions.get(pairKey(pair))),
      ],
    );
    changed.push(...inserted.rows);
  }
  for (const entry of changed) {
    const key = pairKey({ challengeId: entry.challenge_id, repoId: entry.repo_id });
    const revived = existingByPair.has(key);
    outcomes.set(key, { entry, inserted: !revived, revived });
  }
  await writeQueueHistories(
    client,
    actionable.map((pair) => {
      const outcome = outcomes.get(pairKey(pair))!;
      const position = positions.get(pairKey(pair))!;
      return {
        entryId: outcome.entry.id,
        actorId,
        previousStatus: outcome.revived ? "cancelled" : "none",
        newStatus: "waiting",
        action: outcome.revived ? "queue_regenerate" : "enqueue",
        metadata: outcome.revived
          ? { position: "bottom", regeneratedPosition: position }
          : { position: "bottom", generatedPosition: position },
        audit: false as const,
      };
    }),
  );
  await auditMany(
    client,
    actionable.map((pair) => {
      const outcome = outcomes.get(pairKey(pair))!;
      const position = positions.get(pairKey(pair))!;
      return {
        actorId,
        entityType: "queue_entry",
        entityId: outcome.entry.id,
        action: outcome.revived ? "queue_regenerate" : "enqueue",
        ...(outcome.revived
          ? { before: { status: "cancelled" }, after: { status: "waiting", position } }
          : {
              after: {
                challengeId: pair.challengeId,
                repoId: pair.repoId,
                status: "waiting",
                position,
              },
            }),
        source: "admin",
      };
    }),
  );
  return outcomes;
}

async function challengeProjectIds(
  client: pg.PoolClient,
  challengeId: number,
  fixtureMarker = false,
): Promise<number[]> {
  const { rows } = await client.query(
    `SELECT pc.repo_id
       FROM project_challenges pc
       JOIN repos r ON r.id=pc.repo_id AND r.event_key = current_edition()
       JOIN challenges c ON c.id=pc.challenge_id AND c.event_key = current_edition()
      WHERE pc.challenge_id=$1 AND r.is_test_account=$2 AND r.submission_status='submitted'`,
    [challengeId, fixtureMarker],
  );
  return rows.map((row) => Number(row.repo_id));
}

export async function enqueueChallenge(
  challengeId: number,
  actorId: number,
  repoIds?: number[],
): Promise<{ inserted: number[]; alreadyQueued: number[] }> {
  let scopedMarker: boolean | null = null;
  const result = await withTransaction(async (client) => {
    // H54: this endpoint accepts caller-supplied challenge/repo ids, so the
    // capability check alone is not enough to keep synthetic queue graphs
    // out of ordinary operators' writes. Validate the challenge and every
    // repo before creating any entry; the same transaction also covers the
    // prize-derived repo list used when the body omits repoIds.
    const fixtureMarker = await assertQueueChallengeScope(client, actorId, challengeId);
    scopedMarker = fixtureMarker;
    let ids = repoIds;
    if (!ids || ids.length === 0) {
      ids = await challengeProjectIds(client, challengeId, fixtureMarker);
    }
    await assertQueueRepoScopes(client, actorId, ids);

    const inserted: { entry: QueueEntryRow }[] = [];
    const alreadyQueued: number[] = [];
    const outcomes = await enqueueQueueRepos(
      client,
      actorId,
      ids.map((repoId) => ({ repoId, challengeId })),
    );
    const seen = new Set<number>();
    for (const repoId of ids) {
      const outcome = seen.has(repoId) ? null : outcomes.get(pairKey({ repoId, challengeId }));
      seen.add(repoId);
      if (outcome) inserted.push({ entry: outcome.entry });
      else alreadyQueued.push(repoId);
    }
    return { inserted, alreadyQueued };
  });

  await broadcastEntries(
    result.inserted.map(({ entry }) => entry),
    scopedMarker,
  );
  return { inserted: result.inserted.map((i) => i.entry.id), alreadyQueued: result.alreadyQueued };
}

/** Locks the group (serializing generation and clearing) and returns its fixture marker. */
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

/** Every project eligible for the group's challenges, with the challenges it applies to. */
async function collectCandidates(
  client: pg.PoolClient,
  challenges: Array<{ id: number }>,
  fixtureMarker: boolean,
): Promise<Map<number, number[]>> {
  const candidates = new Map<number, number[]>();
  if (challenges.length === 0) return candidates;
  const { rows } = await client.query<{ repo_id: number; challenge_id: number }>(
    `SELECT pc.repo_id, pc.challenge_id
       FROM project_challenges pc
       JOIN repos r ON r.id=pc.repo_id AND r.event_key = current_edition()
       JOIN challenges c ON c.id=pc.challenge_id AND c.event_key = current_edition()
      WHERE pc.challenge_id = ANY($1::int[])
        AND r.is_test_account = $2 AND r.submission_status = 'submitted'
      ORDER BY pc.challenge_id, pc.repo_id`,
    [challenges.map((challenge) => challenge.id), fixtureMarker],
  );
  for (const row of rows) {
    const repoId = Number(row.repo_id);
    const applied = candidates.get(repoId) ?? [];
    applied.push(Number(row.challenge_id));
    candidates.set(repoId, applied);
  }
  return candidates;
}

/** Per-challenge counts of inserted, revived and already-queued projects, plus the rows that changed. */
function tallyOutcomes(
  challenges: Array<{ id: number }>,
  candidates: Map<number, number[]>,
  outcomes: Map<string, QueueGenerationOutcome | null>,
) {
  const changed: QueueEntryRow[] = [];
  const perChallenge = challenges.map((challenge) => {
    const challengeId = Number(challenge.id);
    let inserted = 0;
    let revived = 0;
    let alreadyQueued = 0;
    for (const [repoId, applied] of candidates) {
      if (!applied.includes(challengeId)) continue;
      const outcome = outcomes.get(`${challengeId}:${repoId}`);
      if (!outcome) {
        alreadyQueued += 1;
        continue;
      }
      changed.push(outcome.entry);
      if (outcome.revived) revived += 1;
      else inserted += 1;
    }
    return { challengeId, inserted, revived, alreadyQueued };
  });
  return { changed, perChallenge };
}

/**
 * Generate one queue from its member challenges. Repeated calls only append
 * newly eligible projects (and entries previously cleared by this queue's own
 * reset); existing waiting, called, and evaluated teams keep their positions.
 */
export async function enqueueQueueGroup(
  queueGroupId: number,
  actorId: number,
): Promise<{
  challenges: Array<{
    challengeId: number;
    inserted: number;
    revived: number;
    alreadyQueued: number;
  }>;
  inserted: number;
  revived: number;
  alreadyQueued: number;
}> {
  let scopedMarker: boolean | null = null;
  const result = await withTransaction(async (client) => {
    const fixtureMarker = await lockQueueGroup(client, actorId, queueGroupId);
    scopedMarker = fixtureMarker;
    const { rows: challenges } = await client.query(
      `SELECT c.id FROM queue_group_challenges qgc
        JOIN challenges c ON c.id = qgc.challenge_id
       WHERE qgc.queue_group_id = $1 ORDER BY c.id`,
      [queueGroupId],
    );
    // The group row lock serializes generation. Read whether this is a fresh
    // queue before creating entries so a concurrent generation cannot move a
    // queue that has become operational between this check and insertion.
    const existingEntries = await client.query(
      `SELECT 1
         FROM queue_entries qe
         JOIN queue_group_challenges qgc ON qgc.challenge_id = qe.challenge_id
        WHERE qgc.queue_group_id = $1
        LIMIT 1`,
      [queueGroupId],
    );
    const candidates = await collectCandidates(client, challenges, fixtureMarker);
    const repoIds = [...candidates.keys()];
    const orderedRepoIds =
      existingEntries.rowCount === 0
        ? orderInitialQueueRepos(repoIds, await presentationTimingPreferences(client, repoIds))
        : repoIds;

    await assertQueueRepoScopes(client, actorId, orderedRepoIds);

    const outcomes = await enqueueQueueRepos(
      client,
      actorId,
      orderedRepoIds.flatMap((repoId) =>
        (candidates.get(repoId) ?? []).map((challengeId) => ({ repoId, challengeId })),
      ),
    );
    const { changed, perChallenge } = tallyOutcomes(challenges, candidates, outcomes);
    return { changed, perChallenge };
  });

  await broadcastEntries(result.changed, scopedMarker);
  return {
    challenges: result.perChallenge,
    inserted: result.perChallenge.reduce((sum, row) => sum + row.inserted, 0),
    revived: result.perChallenge.reduce((sum, row) => sum + row.revived, 0),
    alreadyQueued: result.perChallenge.reduce((sum, row) => sum + row.alreadyQueued, 0),
  };
}

/** Clear a queue before its first evaluation, preserving its group/configuration. */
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
        ORDER BY qe.id FOR UPDATE`,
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
