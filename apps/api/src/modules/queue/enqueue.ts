import type pg from "pg";
import { auditMany } from "../../lib/audit.js";
import { writeQueueHistories } from "./history.js";
import { compactQueueGroupPositions, nextBottomPosition } from "./ordering.js";
import type { QueueEntryRow } from "./types.js";

export type QueueGenerationOutcome = {
  entry: QueueEntryRow;
  inserted: boolean;
  revived: boolean;
};

/** Generation only brings back what clearing the queue took out, never a withdrawn team. */
export const canReturnToQueue = (status: string, lastAction: string | undefined) =>
  status === "cancelled" && lastAction === "queue_clear";

export type GenerationPair = { repoId: number; challengeId: number };
export const pairKey = ({ repoId, challengeId }: GenerationPair) => `${challengeId}:${repoId}`;

/** Appends the pairs to the end of their queue, which they all share. Active entries never move. */
export async function enqueueQueueRepos(
  client: pg.PoolClient,
  actorId: number,
  pairs: GenerationPair[],
  /** H53: false when a draw records in one entry where every team went. */
  { audited = true }: { audited?: boolean } = {},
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
    return !entry || canReturnToQueue(entry.status, lastActionById.get(entry.id));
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
        -- H38: teams get their entry's id before they may know their place, so ids never follow it.
        ORDER BY repo_id, challenge_id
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
  if (!audited) return outcomes;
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
