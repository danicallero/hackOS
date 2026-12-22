import type { Queryable } from "../../db/pool.js";
import { GROUP_SIBLING_CHALLENGE_IDS_SQL } from "./groups.js";

/**
 * plan/07 §4: `queue_entries.position` is a dense rank, 1..N over the active (`waiting` |
 * `called`) entries of one queue_group (H46), and every mutation renumbers the group.
 *
 * It is the physical ordering key, not the displayed number. Surfaces show "teams ahead of
 * entering the waiting room", a rank over `waiting` only computed at read time; H30 skips
 * interleave `called` and `waiting` rows, so it cannot be derived from the stored column.
 *
 * Every function here must run in a transaction that already holds the entry lock.
 */

export type RequeuePosition = "top" | "bottom";

export type QueuePlacement = RequeuePosition | { rank: number };

/** Locked in id order so concurrent callers cannot deadlock, then sorted by position. */
async function lockedGroupOrder(
  client: Queryable,
  challengeId: number,
): Promise<Array<{ id: number; position: number | null; status: string }>> {
  // `status` is the `queue_status` enum, so literals instead of a text[] parameter.
  await client.query(
    `SELECT id FROM queue_entries
      WHERE challenge_id IN (${GROUP_SIBLING_CHALLENGE_IDS_SQL})
        AND status IN ('waiting', 'called')
      ORDER BY id
      FOR UPDATE`,
    [challengeId],
  );
  const { rows } = await client.query(
    `SELECT id, position, status FROM queue_entries
      WHERE challenge_id IN (${GROUP_SIBLING_CHALLENGE_IDS_SQL})
        AND status IN ('waiting', 'called')
      ORDER BY position ASC NULLS LAST, id ASC`,
    [challengeId],
  );
  return rows.map((row: { id: number; position: number | null; status: string }) => ({
    id: Number(row.id),
    position: row.position === null ? null : Number(row.position),
    status: row.status,
  }));
}

async function renumber(client: Queryable, orderedIds: number[]): Promise<void> {
  if (orderedIds.length === 0) return;
  await client.query(
    `UPDATE queue_entries qe
        SET position = target.position
       FROM (
         SELECT id, ROW_NUMBER() OVER (ORDER BY ord) AS position
           FROM unnest($1::int[]) WITH ORDINALITY AS t(id, ord)
       ) target
      WHERE qe.id = target.id
        AND qe.position IS DISTINCT FROM target.position`,
    [orderedIds],
  );
}

/** The entry need not be active yet: re-entry sets its status in the same transaction. */
export async function placeEntry(
  client: Queryable,
  challengeId: number,
  entryId: number,
  placement: QueuePlacement,
): Promise<number> {
  const order = await lockedGroupOrder(client, challengeId);
  const ids = order.map((row) => row.id).filter((id) => id !== entryId);

  let index: number;
  if (placement === "top") index = 0;
  else if (placement === "bottom") index = ids.length;
  else index = Math.min(Math.max(placement.rank - 1, 0), ids.length);

  ids.splice(index, 0, entryId);
  await renumber(client, ids);
  return index + 1;
}

/**
 * The rank counts only `waiting` entries, so the submitted number matches what surfaces
 * display. `called` rows keep their relative slot.
 */
export async function placeEntryAtWaitingRank(
  client: Queryable,
  challengeId: number,
  entryId: number,
  waitingRank: number,
): Promise<number> {
  const order = await lockedGroupOrder(client, challengeId);
  const rest = order.filter((row) => row.id !== entryId);

  const target = Math.max(1, Math.trunc(waitingRank));
  let index = rest.length;
  let waitingSeen = 0;
  for (let i = 0; i < rest.length; i++) {
    if (rest[i]?.status === "waiting") {
      waitingSeen += 1;
      if (waitingSeen === target) {
        index = i;
        break;
      }
    }
  }

  const ids = rest.map((row) => row.id);
  ids.splice(index, 0, entryId);
  await renumber(client, ids);
  return index + 1;
}

export async function placeGroupsOnTop(
  client: Queryable,
  groups: ReadonlyMap<number, readonly number[]>,
): Promise<void> {
  if (groups.size === 0) return;
  const groupIds = [...groups.keys()].filter((id) => id > 0);
  const existingByGroup = new Map<number, number[]>();
  if (groupIds.length > 0) {
    await client.query(
      `SELECT qe.id FROM queue_entries qe
        WHERE qe.challenge_id IN (SELECT challenge_id FROM queue_group_challenges WHERE queue_group_id = ANY($1::int[]))
          AND qe.status IN ('waiting', 'called')
        ORDER BY qe.id FOR UPDATE`,
      [groupIds],
    );
    const { rows } = await client.query<{ id: number; queue_group_id: number }>(
      `SELECT qe.id, qgc.queue_group_id FROM queue_entries qe
         JOIN queue_group_challenges qgc ON qgc.challenge_id = qe.challenge_id
        WHERE qgc.queue_group_id = ANY($1::int[]) AND qe.status IN ('waiting', 'called')
        ORDER BY qe.position ASC NULLS LAST, qe.id ASC`,
      [groupIds],
    );
    for (const row of rows) {
      const entries = existingByGroup.get(row.queue_group_id) ?? [];
      entries.push(row.id);
      existingByGroup.set(row.queue_group_id, entries);
    }
  }
  const ids: number[] = [];
  const positions: number[] = [];
  for (const [groupId, movingIds] of groups) {
    const moving = new Set(movingIds);
    const ordered = [
      ...movingIds,
      ...(existingByGroup.get(groupId) ?? []).filter((id) => !moving.has(id)),
    ];
    ordered.forEach((id, index) => {
      ids.push(id);
      positions.push(index + 1);
    });
  }
  await client.query(
    `UPDATE queue_entries qe SET position = target.position
       FROM unnest($1::int[], $2::int[]) AS target(id, position)
      WHERE qe.id = target.id AND qe.position IS DISTINCT FROM target.position`,
    [ids, positions],
  );
}

/** Closes gaps after a removal or a merge without moving anyone. */
export async function compactQueueGroupPositions(
  client: Queryable,
  challengeId: number,
): Promise<void> {
  const order = await lockedGroupOrder(client, challengeId);
  await renumber(
    client,
    order.map((row) => row.id),
  );
}

export async function nextBottomPosition(client: Queryable, challengeId: number): Promise<number> {
  const order = await lockedGroupOrder(client, challengeId);
  return order.length + 1;
}
