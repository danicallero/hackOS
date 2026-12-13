import type { Queryable } from "../../db/pool.js";
import { ConflictError, NotFoundError } from "../../lib/errors.js";
import {
  assertActorSide,
  assertFixtureQueueScope,
  inspectFixtureEnterpriseScopeOfQueueGroup,
  inspectFixtureRoomScopes,
  inspectFixtureRoomScopesOfQueueGroup,
} from "../../lib/fixture-queue-scope.js";
import { isSyntheticOperator } from "../../lib/fixture-subject-scope.js";

/**
 * Multi-edition guard for by-id queue resources (H8): a row of another
 * edition than the viewed one answers 404 exactly like a missing row. A row
 * that does not exist at all is left to the caller's own verdict.
 */
async function assertInViewedEdition(
  client: Queryable,
  table: "rooms" | "queue_groups" | "repos",
  resource: string,
  id: number,
): Promise<void> {
  const { rows } = await client.query<{ in_edition: boolean }>(
    `SELECT event_key = current_edition() AS in_edition FROM ${table} WHERE id = $1`,
    [id],
  );
  if (!rows[0]?.in_edition) throw new NotFoundError(`${resource} not found`, { id });
}

type QueueFixtureMarkers = {
  has_synthetic: boolean;
  has_real: boolean;
  has_entry_marker_mismatch: boolean;
  has_ungrouped_entry?: boolean;
  enterprise_id?: number;
};

function mismatchedQueueGraph(message: string, queueGroupId: number): ConflictError {
  return new ConflictError(message, {
    code: "review_fixture_scope",
    resource: "queueGroup",
    resourceId: queueGroupId,
  });
}

async function assertEnterpriseMatchesGroup(
  client: Queryable,
  queueGroupId: number,
  groupIsSynthetic: boolean,
): Promise<void> {
  const enterprise = await inspectFixtureEnterpriseScopeOfQueueGroup(client, queueGroupId);
  if (
    !enterprise.exists ||
    enterprise.has_synthetic === enterprise.has_real ||
    enterprise.has_synthetic !== groupIsSynthetic
  ) {
    throw mismatchedQueueGraph(
      "Queue fixture markers must match across the queue graph",
      queueGroupId,
    );
  }
}

/** One set-based inspection for every serving room, without a query per room. */
async function assertRoomsMatchGroup(
  client: Queryable,
  queueGroupId: number,
  groupIsSynthetic: boolean,
): Promise<void> {
  for (const room of await inspectFixtureRoomScopesOfQueueGroup(client, queueGroupId)) {
    if (
      !room.exists ||
      (room.has_synthetic && room.has_real) ||
      (room.has_graph && !room.has_synthetic && !room.has_real) ||
      room.has_synthetic !== groupIsSynthetic
    ) {
      throw mismatchedQueueGraph(
        "Queue fixture markers must match across the room graph",
        queueGroupId,
      );
    }
  }
}

/**
 * Resolve the marker for a complete queue group, including every entry's
 * repo marker. Queue transitions lock their entry/group before calling this;
 * keeping this check on that same client makes the boundary transaction-safe.
 */
export async function queueGroupFixtureMarker(
  client: Queryable,
  queueGroupId: number,
): Promise<boolean | null> {
  const { rows } = await client.query<QueueFixtureMarkers>(
    `SELECT COALESCE(bool_or(c.is_test_account IS TRUE), false) AS has_synthetic,
            COALESCE(bool_or(c.is_test_account IS NOT TRUE), false) AS has_real,
            COALESCE(
              bool_or(
                r.id IS NOT NULL
                AND c.is_test_account IS DISTINCT FROM r.is_test_account
              ),
              false
            ) AS has_entry_marker_mismatch,
            qg.enterprise_id
       FROM queue_group_challenges qgc
       JOIN challenges c ON c.id = qgc.challenge_id
       JOIN queue_groups qg ON qg.id = qgc.queue_group_id
       LEFT JOIN queue_entries qe ON qe.challenge_id = qgc.challenge_id
       LEFT JOIN repos r ON r.id = qe.repo_id
      WHERE qgc.queue_group_id = $1
      GROUP BY qg.enterprise_id`,
    [queueGroupId],
  );
  const marker = rows[0];
  // A queue group without a membership row is malformed, just like a group
  // id that was deleted. Never let either case fall through to the real
  // marker (`false`) — callers that carry queue payloads must fail closed.
  if (!marker) return null;
  if (marker.has_entry_marker_mismatch || (marker.has_synthetic && marker.has_real)) {
    throw mismatchedQueueGraph("Queue fixture markers must match", queueGroupId);
  }
  if (marker.has_synthetic || marker.has_real) {
    await assertEnterpriseMatchesGroup(client, queueGroupId, marker.has_synthetic);
    await assertRoomsMatchGroup(client, queueGroupId, marker.has_synthetic);
  }
  return marker.has_synthetic;
}

/** Read complete fixture markers for multiple groups, failing each inconsistent graph closed. */
export async function queueGroupFixtureMarkers(
  client: Queryable,
  groupIds: readonly number[],
): Promise<Map<number, boolean | null>> {
  const result = new Map<number, boolean | null>(groupIds.map((id) => [id, null]));
  if (groupIds.length === 0) return result;
  const { rows } = await client.query<
    QueueFixtureMarkers & {
      id: number;
      enterprise_exists: boolean;
      enterprise_synthetic: boolean;
      enterprise_real: boolean;
    }
  >(
    `WITH group_markers AS (
       SELECT qgc.queue_group_id AS id,
              bool_or(c.is_test_account IS TRUE) AS has_synthetic,
              bool_or(c.is_test_account IS NOT TRUE) AS has_real,
              COALESCE(bool_or(r.id IS NOT NULL AND c.is_test_account IS DISTINCT FROM r.is_test_account), false) AS has_entry_marker_mismatch
         FROM queue_group_challenges qgc
         JOIN challenges c ON c.id = qgc.challenge_id
         LEFT JOIN queue_entries qe ON qe.challenge_id = qgc.challenge_id
         LEFT JOIN repos r ON r.id = qe.repo_id
        WHERE qgc.queue_group_id = ANY($1::int[])
        GROUP BY qgc.queue_group_id
     ), enterprise_markers AS (
       SELECT s.enterprise_id, u.is_test_account AS marker FROM sponsors s JOIN users u ON u.id = s.user_id
       UNION ALL
       SELECT s.enterprise_id, c.is_test_account AS marker FROM sponsors s JOIN challenges c ON c.author = s.id
     )
     SELECT gm.*, e.id IS NOT NULL AS enterprise_exists,
            COALESCE(bool_or(em.marker IS TRUE), false) AS enterprise_synthetic,
            COALESCE(bool_or(em.marker IS NOT TRUE), false) AS enterprise_real
       FROM group_markers gm
       JOIN queue_groups qg ON qg.id = gm.id
       LEFT JOIN enterprises e ON e.id = qg.enterprise_id
       LEFT JOIN enterprise_markers em ON em.enterprise_id = qg.enterprise_id
      GROUP BY gm.id, gm.has_synthetic, gm.has_real, gm.has_entry_marker_mismatch, e.id`,
    [groupIds],
  );
  const links = await client.query<{ queue_group_id: number; room_id: number }>(
    `SELECT queue_group_id, room_id FROM room_queue_groups WHERE queue_group_id = ANY($1::int[])`,
    [groupIds],
  );
  const roomScopes = await inspectFixtureRoomScopes(client, [
    ...new Set(links.rows.map((row) => row.room_id)),
  ]);
  const roomsByGroup = new Map<number, number[]>();
  for (const link of links.rows) {
    const group = roomsByGroup.get(link.queue_group_id) ?? [];
    group.push(link.room_id);
    roomsByGroup.set(link.queue_group_id, group);
  }
  for (const row of rows) {
    const marker = row.has_synthetic;
    if (
      row.has_entry_marker_mismatch ||
      (row.has_synthetic && row.has_real) ||
      !row.enterprise_exists ||
      row.enterprise_synthetic === row.enterprise_real ||
      row.enterprise_synthetic !== marker
    )
      continue;
    const roomsMatch = (roomsByGroup.get(row.id) ?? []).every((roomId) => {
      const room = roomScopes.get(roomId);
      return (
        room?.exists &&
        !(room.has_synthetic && room.has_real) &&
        !(room.has_graph && !room.has_synthetic && !room.has_real) &&
        room.has_synthetic === marker
      );
    });
    if (roomsMatch) result.set(row.id, marker);
  }
  return result;
}

export type QueueChallengeFixtureScope = {
  challengeId: number;
  queueGroupId: number;
  fixtureMarker: boolean;
};

/**
 * Resolve a challenge's complete queue scope for challenge-only reads.
 *
 * Managed challenges must have one queue-group membership. If malformed data
 * reaches the database, callers must not silently fall back to challenge-only
 * filtering because that can expose a partial or mixed
 * queue. The group marker also validates every member challenge, enterprise,
 * and queued repository before the read proceeds.
 */
async function resolveQueueChallengeScope(
  client: Queryable,
  challengeId: number,
): Promise<QueueChallengeFixtureScope> {
  const { rows } = await client.query<{
    is_test_account: boolean;
    queue_group_id: number | null;
    in_edition: boolean;
  }>(
    `SELECT c.is_test_account, qgc.queue_group_id, c.event_key = current_edition() AS in_edition
       FROM challenges c
       LEFT JOIN queue_group_challenges qgc ON qgc.challenge_id = c.id
      WHERE c.id = $1`,
    [challengeId],
  );
  const challenge = rows[0];
  if (!challenge?.in_edition) throw new NotFoundError("Challenge not found", { challengeId });
  if (challenge.queue_group_id == null) {
    throw new ConflictError("Challenge has no complete queue-group scope", {
      code: "review_fixture_scope",
      resource: "challenge",
      resourceId: challengeId,
    });
  }

  const fixtureMarker = await queueGroupFixtureMarker(client, Number(challenge.queue_group_id));
  if (fixtureMarker === null || fixtureMarker !== (challenge.is_test_account === true)) {
    throw new ConflictError("Queue fixture markers must match", {
      code: "review_fixture_scope",
      resource: "challenge",
      resourceId: challengeId,
    });
  }
  return {
    challengeId,
    queueGroupId: Number(challenge.queue_group_id),
    fixtureMarker,
  };
}

/** Require a caller-supplied fixture marker to match the complete challenge scope. */
export async function assertQueueChallengeReadScope(
  client: Queryable,
  challengeId: number,
  fixtureMarker: boolean,
): Promise<QueueChallengeFixtureScope> {
  const scope = await resolveQueueChallengeScope(client, challengeId);
  if (scope.fixtureMarker !== fixtureMarker) {
    throw new ConflictError("Queue fixture markers must match", {
      code: "review_fixture_scope",
      resource: "challenge",
      resourceId: challengeId,
    });
  }
  return scope;
}

async function assertRepoFixtureGraph(client: Queryable, repoId: number): Promise<void> {
  const { rows } = await client.query<QueueFixtureMarkers>(
    `SELECT COALESCE(bool_or(c.is_test_account IS TRUE), false) AS has_synthetic,
            COALESCE(bool_or(c.is_test_account IS NOT TRUE), false) AS has_real,
            COALESCE(
              bool_or(c.is_test_account IS DISTINCT FROM r.is_test_account),
              false
            ) AS has_entry_marker_mismatch,
            COALESCE(bool_or(qgc.queue_group_id IS NULL), false) AS has_ungrouped_entry
       FROM queue_entries qe
       JOIN challenges c ON c.id = qe.challenge_id
       JOIN repos r ON r.id = qe.repo_id
       LEFT JOIN queue_group_challenges qgc ON qgc.challenge_id = qe.challenge_id
      WHERE qe.repo_id = $1`,
    [repoId],
  );
  const marker = rows[0];
  if (
    marker?.has_ungrouped_entry ||
    marker?.has_entry_marker_mismatch ||
    (marker?.has_synthetic && marker.has_real)
  ) {
    throw new ConflictError("Queue fixture markers must match", {
      code: "review_fixture_scope",
      resource: "repo",
      resourceId: repoId,
    });
  }
}

type ActorMarkerHint = boolean | Promise<boolean>;

/**
 * The actor's synthetic marker as an already-started promise. Callers that
 * hold a request-scoped read pass it as `hint`; otherwise one read is issued
 * here and shared by every check in the assert (previously one per check).
 */
function actorMarker(
  client: Queryable,
  actorId: number,
  hint: ActorMarkerHint | undefined,
): Promise<boolean> {
  const marker = Promise.resolve(hint ?? isSyntheticOperator(client, actorId));
  marker.catch(() => undefined);
  return marker;
}

/**
 * Assert an entry and its complete queue graph are in the actor's marker scope.
 * `actorIsSyntheticHint` lets a request-scoped caller reuse one actor read.
 */
export async function assertQueueEntryScope(
  client: Queryable,
  actorId: number,
  entryId: number,
  actorIsSyntheticHint?: ActorMarkerHint,
): Promise<boolean> {
  // One read serves both the entry-side fixture verdict and the queue-group
  // lookup (they were two reads of the same row). Order of verdicts is kept:
  // entry marker mismatch, actor side, missing group scope, group graph.
  const { rows } = await client.query<{
    challenge_is_test_account: boolean;
    repo_is_test_account: boolean;
    queue_group_id: number | null;
    in_edition: boolean;
  }>(
    `SELECT c.is_test_account AS challenge_is_test_account,
            r.is_test_account AS repo_is_test_account,
            qgc.queue_group_id,
            qe.event_key = current_edition() AS in_edition
       FROM queue_entries qe
       JOIN challenges c ON c.id = qe.challenge_id
       JOIN repos r ON r.id = qe.repo_id
       LEFT JOIN queue_group_challenges qgc ON qgc.challenge_id = qe.challenge_id
      WHERE qe.id = $1`,
    [entryId],
  );
  const row = rows[0];
  if (row && !row.in_edition) throw new NotFoundError("Queue entry not found", { entryId });
  if (row && row.challenge_is_test_account !== row.repo_is_test_account) {
    throw new ConflictError("Queue fixture markers must match", {
      code: "review_fixture_scope",
      entryId,
    });
  }
  const actorIsSynthetic = await actorMarker(client, actorId, actorIsSyntheticHint);
  assertActorSide(row?.challenge_is_test_account === true, actorIsSynthetic);
  if (row?.queue_group_id == null) {
    throw new ConflictError("Queue entry has no complete queue-group scope", {
      code: "review_fixture_scope",
      resource: "entry",
      resourceId: entryId,
    });
  }
  const groupIsSynthetic = await queueGroupFixtureMarker(client, row.queue_group_id);
  if (groupIsSynthetic === null || groupIsSynthetic !== (row.challenge_is_test_account === true)) {
    throw new ConflictError("Queue fixture markers must match", {
      code: "review_fixture_scope",
      resource: "entry",
      resourceId: entryId,
    });
  }
  return actorIsSynthetic;
}

/** Assert a room's actor marker and every served queue group marker agree. */
export async function assertQueueRoomScope(
  client: Queryable,
  actorId: number,
  roomId: number,
  actorIsSyntheticHint?: ActorMarkerHint,
): Promise<boolean> {
  await assertInViewedEdition(client, "rooms", "Room", roomId);
  const actorIsSynthetic = await assertFixtureQueueScope(
    client,
    actorId,
    "room",
    roomId,
    actorIsSyntheticHint,
  );
  const { rows } = await client.query<{ queue_group_id: number }>(
    `SELECT queue_group_id FROM room_queue_groups WHERE room_id = $1`,
    [roomId],
  );
  const groupMarkers = await queueGroupFixtureMarkers(
    client,
    rows.map((row) => Number(row.queue_group_id)),
  );
  let fixtureMarker: boolean | undefined;
  for (const row of rows) {
    const groupId = Number(row.queue_group_id);
    const groupMarker =
      groupMarkers.get(groupId) ?? (await queueGroupFixtureMarker(client, groupId));
    if (groupMarker === null) {
      throw new ConflictError("Queue fixture markers must match", {
        code: "review_fixture_scope",
        resource: "room",
        resourceId: roomId,
      });
    }
    if (fixtureMarker !== undefined && groupMarker !== fixtureMarker) {
      throw new ConflictError("Queue fixture markers must match", {
        code: "review_fixture_scope",
        resource: "room",
        resourceId: roomId,
      });
    }
    fixtureMarker = groupMarker;
  }
  return actorIsSynthetic;
}

/** Assert a queue group, including all queued repos, is in actor scope. */
export async function assertQueueGroupScope(
  client: Queryable,
  actorId: number,
  queueGroupId: number,
): Promise<boolean> {
  await assertInViewedEdition(client, "queue_groups", "Queue group", queueGroupId);
  const actorIsSynthetic = await assertFixtureQueueScope(
    client,
    actorId,
    "queueGroup",
    queueGroupId,
  );
  if ((await queueGroupFixtureMarker(client, queueGroupId)) === null) {
    throw new ConflictError("Queue group has no complete fixture scope", {
      code: "review_fixture_scope",
      resource: "queueGroup",
      resourceId: queueGroupId,
    });
  }
  return actorIsSynthetic;
}

/** Assert a challenge and its queue group are in actor scope. */
export async function assertQueueChallengeScope(
  client: Queryable,
  actorId: number,
  challengeId: number,
  actorIsSyntheticHint?: ActorMarkerHint,
): Promise<boolean> {
  const actorIsSynthetic = await assertFixtureQueueScope(
    client,
    actorId,
    "challenge",
    challengeId,
    actorIsSyntheticHint,
  );
  const scope = await resolveQueueChallengeScope(client, challengeId);
  if (scope.fixtureMarker !== actorIsSynthetic) {
    throw new ConflictError("Queue fixture markers must match", {
      code: "review_fixture_scope",
      resource: "challenge",
      resourceId: challengeId,
    });
  }
  return actorIsSynthetic;
}

/** Assert a repo and every queue entry referencing it are in actor scope. */
export async function assertQueueRepoScope(
  client: Queryable,
  actorId: number,
  repoId: number,
  actorIsSyntheticHint?: ActorMarkerHint,
): Promise<boolean> {
  await assertInViewedEdition(client, "repos", "Repo", repoId);
  const actorIsSynthetic = await assertFixtureQueueScope(
    client,
    actorId,
    "repo",
    repoId,
    actorIsSyntheticHint,
  );
  await assertRepoFixtureGraph(client, repoId);
  const { rows: repoRows } = await client.query<{ is_test_account: boolean }>(
    `SELECT is_test_account FROM repos WHERE id = $1`,
    [repoId],
  );
  const { rows: groupRows } = await client.query<{ queue_group_id: number }>(
    `SELECT DISTINCT qgc.queue_group_id
       FROM queue_entries qe
       JOIN queue_group_challenges qgc ON qgc.challenge_id = qe.challenge_id
      WHERE qe.repo_id = $1`,
    [repoId],
  );
  const repoMarker = repoRows[0]?.is_test_account === true;
  const groupMarkers = await queueGroupFixtureMarkers(
    client,
    groupRows.map((row) => Number(row.queue_group_id)),
  );
  for (const row of groupRows) {
    const groupId = Number(row.queue_group_id);
    const groupMarker =
      groupMarkers.get(groupId) ?? (await queueGroupFixtureMarker(client, groupId));
    if (groupMarker === null || groupMarker !== repoMarker) {
      throw new ConflictError("Queue fixture markers must match", {
        code: "review_fixture_scope",
        resource: "repo",
        resourceId: repoId,
      });
    }
  }
  return actorIsSynthetic;
}

/** Validate many repo graphs with the same verdicts as assertQueueRepoScope, in input order. */
export async function assertQueueRepoScopes(
  client: Queryable,
  actorId: number,
  repoIds: readonly number[],
): Promise<void> {
  if (repoIds.length === 0) return;
  const { rows } = await client.query<{
    id: number;
    in_edition: boolean;
    is_test_account: boolean;
    has_synthetic: boolean;
    has_real: boolean;
    has_entry_marker_mismatch: boolean;
    has_ungrouped_entry: boolean;
    group_ids: number[];
  }>(
    `SELECT r.id, r.event_key = current_edition() AS in_edition, r.is_test_account,
            COALESCE(bool_or(c.is_test_account IS TRUE) FILTER (WHERE c.id IS NOT NULL), false) AS has_synthetic,
            COALESCE(bool_or(c.is_test_account IS NOT TRUE) FILTER (WHERE c.id IS NOT NULL), false) AS has_real,
            COALESCE(bool_or(c.is_test_account IS DISTINCT FROM r.is_test_account) FILTER (WHERE c.id IS NOT NULL), false) AS has_entry_marker_mismatch,
            COALESCE(bool_or(qgc.queue_group_id IS NULL) FILTER (WHERE c.id IS NOT NULL), false) AS has_ungrouped_entry,
            COALESCE(array_agg(DISTINCT qgc.queue_group_id) FILTER (WHERE qgc.queue_group_id IS NOT NULL), '{}'::int[]) AS group_ids
       FROM repos r
       LEFT JOIN queue_entries qe ON qe.repo_id = r.id
       LEFT JOIN challenges c ON c.id = qe.challenge_id
       LEFT JOIN queue_group_challenges qgc ON qgc.challenge_id = c.id
      WHERE r.id = ANY($1::int[])
      GROUP BY r.id`,
    [repoIds],
  );
  const repoById = new Map(rows.map((row) => [row.id, row]));
  const actorIsSynthetic = await isSyntheticOperator(client, actorId);
  const groupMarkers = await queueGroupFixtureMarkers(client, [
    ...new Set(rows.flatMap((row) => row.group_ids)),
  ]);
  for (const repoId of repoIds) {
    const row = repoById.get(repoId);
    if (!row?.in_edition) throw new NotFoundError("Repo not found", { id: repoId });
    assertActorSide(row.is_test_account === true, actorIsSynthetic);
    if (
      row.has_ungrouped_entry ||
      row.has_entry_marker_mismatch ||
      (row.has_synthetic && row.has_real)
    ) {
      throw new ConflictError("Queue fixture markers must match", {
        code: "review_fixture_scope",
        resource: "repo",
        resourceId: repoId,
      });
    }
    for (const groupId of row.group_ids) {
      const marker = groupMarkers.get(groupId) ?? (await queueGroupFixtureMarker(client, groupId));
      if (marker === null || marker !== row.is_test_account) {
        throw new ConflictError("Queue fixture markers must match", {
          code: "review_fixture_scope",
          resource: "repo",
          resourceId: repoId,
        });
      }
    }
  }
}
