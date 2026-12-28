import type { Queryable } from "../../db/pool.js";
import { GROUP_SIBLING_CHALLENGE_IDS_SQL } from "./groups.js";
import { queuePositionsSql } from "./positions.js";

/**
 * docs/product/rules.md §4: `queue_entries.position` is a dense rank, 1..N over the active (`waiting` |
 * `called`) entries of one queue_group (H46), and every mutation renumbers the group.
 *
 * It is the physical ordering key, not the displayed number: that one is `queuePositionsSql`
 * (positions.ts). H30 skips interleave `called` and `waiting` rows here, so a called team can sit
 * behind one that is still waiting.
 *
 * A team queued for several challenges of a shared queue (H46) has one row per challenge and one
 * place, so its waiting rows always move together; otherwise the one left behind would keep it.
 *
 * Every function here must run in a transaction that already holds the entry lock.
 */

export type RequeuePosition = "top" | "bottom";

type OrderedEntry = { id: number; repoId: number; status: string };

/** Locked in id order so concurrent callers cannot deadlock, then sorted by position. */
async function lockedGroupOrder(client: Queryable, challengeId: number): Promise<OrderedEntry[]> {
  // `status` is the `queue_status` enum, so literals instead of a text[] parameter.
  await client.query(
    `SELECT id FROM queue_entries
      WHERE challenge_id IN (${GROUP_SIBLING_CHALLENGE_IDS_SQL})
        AND status IN ('waiting', 'called')
      ORDER BY id
      FOR UPDATE`,
    [challengeId],
  );
  const { rows } = await client.query<{ id: number; repo_id: number; status: string }>(
    `SELECT id, repo_id, status FROM queue_entries
      WHERE challenge_id IN (${GROUP_SIBLING_CHALLENGE_IDS_SQL})
        AND status IN ('waiting', 'called')
      ORDER BY position ASC NULLS LAST, id ASC`,
    [challengeId],
  );
  return rows.map((row) => ({
    id: Number(row.id),
    repoId: Number(row.repo_id),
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

async function teamOf(client: Queryable, entryId: number): Promise<number> {
  const { rows } = await client.query<{ repo_id: number }>(
    `SELECT repo_id FROM queue_entries WHERE id = $1`,
    [entryId],
  );
  return Number(rows[0]?.repo_id);
}

/** The entry need not be active yet: re-entry sets its status in the same transaction. */
async function placeTeam(
  client: Queryable,
  challengeId: number,
  entryId: number,
  indexIn: (rest: OrderedEntry[], repoId: number) => number | Promise<number>,
): Promise<number> {
  const order = await lockedGroupOrder(client, challengeId);
  const repoId = await teamOf(client, entryId);
  const siblings = order.filter(
    (row) => row.id !== entryId && row.repoId === repoId && row.status === "waiting",
  );
  const rest = order.filter((row) => row.id !== entryId && !siblings.includes(row));
  const index = await indexIn(rest, repoId);
  const ids = rest.map((row) => row.id);
  ids.splice(index, 0, entryId, ...siblings.map((row) => row.id));
  await renumber(client, ids);
  return index + 1;
}

export function placeEntry(
  client: Queryable,
  challengeId: number,
  entryId: number,
  placement: RequeuePosition,
): Promise<number> {
  return placeTeam(client, challengeId, entryId, (rest) => (placement === "top" ? 0 : rest.length));
}

/** Before the waiting team `pick` returns, or last when there is none. */
function placeBeforeWaitingTeam(
  client: Queryable,
  challengeId: number,
  entryId: number,
  pick: (calledTeams: number) => number,
): Promise<number> {
  return placeTeam(client, challengeId, entryId, async (rest, repoId) => {
    const { rows: teams } = await client.query<{ entry_id: number; status: string }>(
      `SELECT p.entry_id, p.status
         FROM (${queuePositionsSql(
           "SELECT queue_group_id FROM queue_group_challenges WHERE challenge_id = $1",
         )}) p
        WHERE p.repo_id <> $2
          AND p.is_test_account = (SELECT is_test_account FROM repos WHERE id = $2)
        ORDER BY p.position`,
      [challengeId, repoId],
    );
    const waiting = teams.filter((team) => team.status === "waiting");
    const next = waiting[Math.max(0, pick(teams.length - waiting.length))];
    const index = next ? rest.findIndex((row) => row.id === Number(next.entry_id)) : -1;
    return index === -1 ? rest.length : index;
  });
}

/**
 * H30: `position` is the number the surfaces show (positions.ts). The called teams enter first, so
 * a smaller number lands on the first place after them.
 */
export function placeEntryAtPosition(
  client: Queryable,
  challengeId: number,
  entryId: number,
  position: number,
): Promise<number> {
  return placeBeforeWaitingTeam(
    client,
    challengeId,
    entryId,
    (calledTeams) => Math.trunc(position) - calledTeams - 1,
  );
}

export function placeEntryBehindHead(
  client: Queryable,
  challengeId: number,
  entryId: number,
): Promise<number> {
  return placeBeforeWaitingTeam(client, challengeId, entryId, () => 1);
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
