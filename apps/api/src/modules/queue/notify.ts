import { EVENTS, SSE_TOPICS } from "@hackos/shared/events";
import type { Job } from "bullmq";
import type { Queryable } from "../../db/pool.js";
import { pool } from "../../db/pool.js";
import { observeParticipantInvalidation } from "../../lib/metrics.js";
import { getQueue, registerWorker } from "../../lib/queues.js";
import { broadcast } from "../../lib/sse.js";
import { requestLiveActivitySync } from "../live-activities/kick.js";
import { notifyMany, QUEUE_STAFF_CATEGORY } from "../notifications/service.js";
import { broadcastQueueEventWithMarker, queueFixtureMarker } from "./broadcast.js";
import { REPO_MEMBER_RELATION_SQL } from "./membership.js";

/**
 * Team members for a repo. `submissions` is the normal source; the
 * primary-email fallback resolves accepted invitations while membership rows
 * are being repaired.
 */
export async function repoMemberIds(
  client: Queryable,
  repoId: number,
  fixtureMarker?: boolean,
): Promise<number[]> {
  const { rows } = await client.query(
    `SELECT DISTINCT m.user_id
       FROM (${REPO_MEMBER_RELATION_SQL}) m
       JOIN users u ON u.id = m.user_id
      WHERE m.repo_id = $1
        ${fixtureMarker === undefined ? "" : "AND u.is_test_account = $2"}`,
    fixtureMarker === undefined ? [repoId] : [repoId, fixtureMarker],
  );
  return rows.map((r: { user_id: number }) => r.user_id);
}

/** Shared context (challenge/team names + member id-to-name map) every notifyTeam* helper needs. */
async function loadNotifyContext(
  client: Queryable,
  params: { challengeId: number; repoId: number; memberIds: number[] },
): Promise<{ challengeName: string; teamName: string; nameById: Map<number, string | null> }> {
  const { rows: ctxRows } = await client.query(
    `SELECT c.title AS challenge_name, r.name AS team_name FROM challenges c, repos r
      WHERE c.id = $1 AND r.id = $2`,
    [params.challengeId, params.repoId],
  );
  const challengeName: string = ctxRows[0]?.challenge_name ?? "";
  const teamName: string = ctxRows[0]?.team_name ?? "";

  const { rows: userRows } = await client.query(
    `SELECT id, name FROM users
      WHERE id = ANY($1)
        AND account_state = 'active' AND anonymized_at IS NULL`,
    [params.memberIds],
  );
  const nameById = new Map<number, string | null>(
    userRows.map((u: { id: number; name: string | null }) => [u.id, u.name]),
  );

  return { challengeName, teamName, nameById };
}

type QueueNotificationEntry = {
  challenge_id: number;
  repo_id: number;
  status: string;
  assigned_room_id: number | null;
};

type ParticipantInvalidationJobData = {
  challengeId: number;
  queueGroupId?: number;
  challengeIds?: number[];
};

const MERGE_PARTICIPANT_INVALIDATION_COMMAND = "h54_merge_participant_invalidation";
const MERGE_PARTICIPANT_INVALIDATION_LUA = `
local data = redis.call("HGET", KEYS[1], "data")
if not data then return 0 end

local current = cjson.decode(data)
local incoming = cjson.decode(ARGV[1])
local ids = {}
local seen = {}

local function add(value)
  if type(value) == "number" and value == math.floor(value) and not seen[value] then
    seen[value] = true
    table.insert(ids, value)
  end
end

add(current.challengeId)
if current.challengeIds then
  for _, value in ipairs(current.challengeIds) do add(value) end
end
for _, value in ipairs(incoming) do add(value) end

if #ids > 1 then
  current.challengeIds = ids
  redis.call("HSET", KEYS[1], "data", cjson.encode(current))
end
return #ids
`;
const mergeParticipantInvalidationClients = new WeakSet<object>();

/**
 * Merge topology challenge ids in Redis, rather than read/replace-writing the
 * BullMQ job hash. Queue workers run in multiple processes, so a pair of
 * concurrent `Job.updateData` calls can otherwise lose one side of the union.
 */
async function mergeDurableChallengeIds(
  queue: ReturnType<typeof getQueue>,
  jobId: string,
  challengeIds: readonly number[],
): Promise<void> {
  const client = await queue.client;
  if (!mergeParticipantInvalidationClients.has(client)) {
    client.defineCommand(MERGE_PARTICIPANT_INVALIDATION_COMMAND, {
      numberOfKeys: 1,
      lua: MERGE_PARTICIPANT_INVALIDATION_LUA,
    });
    mergeParticipantInvalidationClients.add(client);
  }
  await client.runCommand(MERGE_PARTICIPANT_INVALIDATION_COMMAND, [
    queue.toKey(jobId),
    JSON.stringify(challengeIds),
  ]);
}

/**
 * Notifications are invoked from the transition transaction, but their
 * inputs are plain ids/labels and can become stale when a helper is called
 * directly or reused by a future worker. Re-read and lock the entry before
 * emitting any participant-facing side effect so a call/pre-call can never
 * describe a row that has already moved on.
 */
async function lockNotificationEntry(
  client: Queryable,
  params: { entryId: number; challengeId: number; repoId: number },
  expectedStatus: string,
  expectedRoomId?: number,
): Promise<QueueNotificationEntry | null> {
  const { rows } = await client.query<QueueNotificationEntry>(
    `SELECT challenge_id, repo_id, status, assigned_room_id
       FROM queue_entries
      WHERE id = $1
      FOR UPDATE`,
    [params.entryId],
  );
  const entry = rows[0];
  if (
    !entry ||
    Number(entry.challenge_id) !== params.challengeId ||
    Number(entry.repo_id) !== params.repoId ||
    entry.status !== expectedStatus ||
    (expectedRoomId !== undefined &&
      (entry.assigned_room_id == null || Number(entry.assigned_room_id) !== expectedRoomId))
  ) {
    return null;
  }
  return entry;
}

/**
 * H29/H38: "ve a esperar a la sala X". Goes through the generic notify()
 * module (H51/H53) so a call reaches the recipient's inbox AND every other
 * configured channel (email/push), not just push — `queue` is a mandatory
 * category so every requested channel is enqueued regardless of preference.
 * Also broadcasts on the member's personal SSE topic so an open participant
 * view updates live.
 */
export async function notifyTeamCalled(client: Queryable, params: TeamCalledParams): Promise<void> {
  const publish = await prepareTeamCalled(client, params);
  await publish();
}

type TeamCalledParams = {
  entryId: number;
  challengeId: number;
  repoId: number;
  roomId: number;
  roomName: string;
  roomLocation?: string | null;
  /** Marker already verified in the caller's transaction; skips the entry-graph lookup. */
  fixtureMarker?: boolean;
};

/**
 * Transactional half of {@link notifyTeamCalled}: validates the entry and
 * enqueues the inbox/push rows on the caller's client. The realtime half
 * (member SSE, Live Activity kick, operator echo) is returned as a thunk the
 * caller runs AFTER its transaction commits, so a slow Valkey/BullMQ never
 * holds the entry/room locks and a client never refetches an uncommitted
 * state (H29, H38).
 */
export async function prepareTeamCalled(
  client: Queryable,
  params: TeamCalledParams,
): Promise<() => Promise<void>> {
  const nothing = async () => {};
  if (!(await lockNotificationEntry(client, params, "called", params.roomId))) {
    return nothing;
  }
  const fixtureMarker =
    params.fixtureMarker ?? (await queueFixtureMarker(client, "entry", params.entryId));
  if (fixtureMarker === null) return nothing;
  const memberIds = await repoMemberIds(client, params.repoId, fixtureMarker);
  if (memberIds.length === 0) return nothing;

  const { challengeName, teamName, nameById } = await loadNotifyContext(client, {
    challengeId: params.challengeId,
    repoId: params.repoId,
    memberIds,
  });
  // H29: same opt-in staff push used by notify-enter (queue.staff), so
  // operators with a backgrounded app still get a device notification the
  // moment a team is called, not just the live SSE echo.
  const { rows: staffRows } = await client.query(
    `SELECT DISTINCT np.user_id
       FROM notification_preferences np
       JOIN users u ON u.id = np.user_id
      WHERE np.category = $1 AND np.channel = 'push' AND np.enabled = true
        AND u.account_state = 'active' AND u.anonymized_at IS NULL
        AND u.is_test_account = $2`,
    [QUEUE_STAFF_CATEGORY, fixtureMarker],
  );

  const payload = {
    entryId: params.entryId,
    challengeId: params.challengeId,
    roomId: params.roomId,
    roomName: params.roomName,
    roomLocation: params.roomLocation ?? null,
  };
  // One set-based insert for team members and staff: same rows, one round trip.
  await notifyMany(client, [
    ...memberIds.map((userId) => ({
      userId,
      category: "queue",
      payload: {
        ...payload,
        template: "queue.called",
        vars: {
          name: nameById.get(userId) ?? "",
          teamName,
          challengeName,
          roomName: params.roomName,
        },
      },
      fixtureMarker,
    })),
    ...(staffRows as { user_id: number }[]).map((row) => ({
      userId: row.user_id,
      category: QUEUE_STAFF_CATEGORY,
      channels: ["push" as const],
      payload: {
        entryId: params.entryId,
        roomId: params.roomId,
        template: "queue.staff.called",
        vars: { teamName, challengeName, roomName: params.roomName },
      },
      fixtureMarker,
    })),
  ]);

  return async () => {
    await Promise.all([
      ...memberIds.map((userId) =>
        broadcast(`${SSE_TOPICS.USER_PREFIX}${userId}`, EVENTS.USER_QUEUE_CALLED, payload),
      ),
      // #966: push the "go to room" Live Activity update without waiting for
      // the worker's next repetition.
      requestLiveActivitySync(),
      // Operator-facing echo on the shared queue topic, carrying the team name
      // so the queue-ops screen can hint "team X should arrive at room Y".
      broadcastQueueEventWithMarker(fixtureMarker, EVENTS.QUEUE_TEAM_CALLED, {
        ...payload,
        teamName,
      }),
    ]);
  };
}

/** One team's pre-call warning, as claimed by the pump (H38). */
export type PreCallNotification = {
  entryId: number;
  challengeId: number;
  repoId: number;
  etaMinutes: number;
};

/**
 * H38 pre-aviso for every team the pump claimed in one queue group: one
 * member lookup, one context lookup and one `notifyMany` for the whole batch.
 * The caller already holds the group/entry locks and has just claimed these
 * waiting entries, so no per-entry re-lock is needed. Returns the member SSE
 * push as a thunk to run AFTER the transaction commits.
 */
export async function prepareTeamPreCalls(
  client: Queryable,
  requested: readonly PreCallNotification[],
  fixtureMarker: boolean,
): Promise<() => Promise<void>> {
  const nothing = async () => {};
  let teams = requested;
  if (teams.length === 0) return nothing;
  // Never describe a row that has already moved on: only entries still
  // waiting with their warning marker set may produce a notification.
  const { rows: liveRows } = await client.query<{
    id: number;
    challenge_id: number;
    repo_id: number;
  }>(
    `SELECT id, challenge_id, repo_id
       FROM queue_entries
      WHERE id = ANY($1::int[]) AND status = 'waiting' AND precalled_at IS NOT NULL`,
    [teams.map((team) => team.entryId)],
  );
  const live = new Map(liveRows.map((row) => [Number(row.id), row]));
  teams = teams.filter((team) => {
    const row = live.get(team.entryId);
    return (
      row !== undefined &&
      Number(row.challenge_id) === team.challengeId &&
      Number(row.repo_id) === team.repoId
    );
  });
  if (teams.length === 0) return nothing;
  const repoIds = [...new Set(teams.map((team) => team.repoId))];
  const { rows: memberRows } = await client.query<{ repo_id: number; user_id: number }>(
    `SELECT DISTINCT m.repo_id, m.user_id
       FROM (${REPO_MEMBER_RELATION_SQL}) m
       JOIN users u ON u.id = m.user_id
      WHERE m.repo_id = ANY($1::int[]) AND u.is_test_account = $2`,
    [repoIds, fixtureMarker],
  );
  if (memberRows.length === 0) return nothing;
  const membersByRepo = new Map<number, number[]>();
  for (const row of memberRows) {
    const list = membersByRepo.get(Number(row.repo_id)) ?? [];
    list.push(Number(row.user_id));
    membersByRepo.set(Number(row.repo_id), list);
  }

  const { rows: challengeRows } = await client.query<{ id: number; title: string }>(
    `SELECT id, title FROM challenges WHERE id = ANY($1::int[])`,
    [[...new Set(teams.map((team) => team.challengeId))]],
  );
  const { rows: repoRows } = await client.query<{ id: number; name: string }>(
    `SELECT id, name FROM repos WHERE id = ANY($1::int[])`,
    [repoIds],
  );
  const { rows: userRows } = await client.query<{ id: number; name: string | null }>(
    `SELECT id, name FROM users
      WHERE id = ANY($1::int[]) AND account_state = 'active' AND anonymized_at IS NULL`,
    [[...new Set(memberRows.map((row) => Number(row.user_id)))]],
  );
  const challengeName = new Map(challengeRows.map((row) => [Number(row.id), row.title]));
  const teamName = new Map(repoRows.map((row) => [Number(row.id), row.name]));
  const userName = new Map(userRows.map((row) => [Number(row.id), row.name]));

  const pushes: { userId: number; payload: Record<string, unknown> }[] = [];
  const items = teams.flatMap((team) =>
    (membersByRepo.get(team.repoId) ?? []).map((userId) => {
      const payload = {
        entryId: team.entryId,
        challengeId: team.challengeId,
        etaMinutes: team.etaMinutes,
      };
      pushes.push({ userId, payload });
      return {
        userId,
        category: "queue",
        payload: {
          ...payload,
          template: "queue.precall",
          vars: {
            name: userName.get(userId) ?? "",
            teamName: teamName.get(team.repoId) ?? "",
            challengeName: challengeName.get(team.challengeId) ?? "",
            etaMinutes: String(team.etaMinutes),
          },
        },
        fixtureMarker,
      };
    }),
  );
  // "queue" is the mandatory category, so every configured channel fires
  // regardless of preference (same contract as queue.called).
  await notifyMany(client, items);
  return async () => {
    await Promise.all(
      pushes.map(({ userId, payload }) =>
        broadcast(`${SSE_TOPICS.USER_PREFIX}${userId}`, EVENTS.USER_QUEUE_PRECALL, payload),
      ),
    );
  };
}

/**
 * The challenge's current queue group. A challenge may have been deleted from
 * its old group while that group still serves sibling challenges: if the
 * explicit group id still has members, publish that group's refresh; an
 * empty/deleted stale id has no safe recipient set and must be dropped.
 */
async function resolveInvalidationGroupId(
  db: Queryable,
  challengeId: number,
  requestedGroupId?: number,
): Promise<number | null> {
  const { rows: currentRows } = await db.query<{ queue_group_id: number }>(
    `SELECT queue_group_id
       FROM queue_group_challenges
      WHERE challenge_id = $1`,
    [challengeId],
  );
  const currentGroupId = currentRows[0]?.queue_group_id;
  if (currentGroupId != null) return Number(currentGroupId);
  if (requestedGroupId == null) return null;
  const { rows: requestedRows } = await db.query<{ queue_group_id: number }>(
    `SELECT queue_group_id
       FROM queue_group_challenges
      WHERE queue_group_id = $1
      LIMIT 1`,
    [requestedGroupId],
  );
  return requestedRows[0] ? Number(requestedRows[0].queue_group_id) : null;
}

/**
 * Signal only the participants whose own H38 read model can have changed.
 * The event intentionally carries just the challenge id; clients refetch the
 * authenticated read model instead of receiving another team's queue data.
 */
export async function notifyChallengeQueueChanged(
  client: Queryable,
  challengeId: number,
  requestedGroupId?: number,
  relatedChallengeIds: readonly number[] = [],
  resolvedGroupHint?: number | null,
): Promise<"queued" | "coalesced" | "dropped"> {
  // #966 (H38): the same change can start, move or end a queue Live
  // Activity; the debounced kick runs the worker without waiting 20 s.
  await requestLiveActivitySync();
  const queue = getQueue(QUEUE_PARTICIPANT_INVALIDATIONS);
  let queueGroupId: number | null = null;
  try {
    queueGroupId =
      resolvedGroupHint === undefined
        ? await resolveInvalidationGroupId(client, challengeId, requestedGroupId)
        : resolvedGroupHint;
  } catch (err) {
    // Participant refresh is best effort. If the post-commit lookup is
    // unavailable, retain the old challenge-scoped debounce key instead of
    // turning a completed queue transition into a request failure.
    console.error(`[queue] unable to resolve invalidation group for challenge ${challengeId}`, err);
  }
  const jobId = queueGroupId == null ? `challenge-${challengeId}` : `group-${queueGroupId}`;
  const topologyChallengeIds =
    requestedGroupId == null
      ? []
      : [...new Set([challengeId, ...relatedChallengeIds].filter(Number.isFinite))];
  const locallyCoalesced = participantInvalidationJobsInFlight.has(jobId);
  participantInvalidationJobsInFlight.add(jobId);
  try {
    // The lookup is only telemetry; the jobId remains the correctness
    // mechanism. A concurrent caller may win between getJob() and add(), but
    // that race affects the counter only, never the single-job invariant.
    const existing = locallyCoalesced || Boolean(await queue.getJob(jobId));
    await queue.add(
      "challenge-changed",
      {
        challengeId,
        ...(queueGroupId == null ? {} : { queueGroupId }),
        ...(topologyChallengeIds.length > 1 ? { challengeIds: topologyChallengeIds } : {}),
      },
      {
        // H38 (#544): one delayed job per queue group is the debounce window.
        // Repeated transitions during a burst reuse this job instead of making
        // every participant refetch once per transition.
        jobId,
        delay: 250,
        removeOnComplete: true,
        removeOnFail: true,
      },
    );
    if (topologyChallengeIds.length > 1) {
      // BullMQ returns the existing job when a duplicate jobId is added. An
      // ordinary queue transition may therefore already have created this
      // group's debounce job before a topology mutation contributes an
      // orphaned/source-side challenge. Merge the snapshot into that durable
      // job atomically or the later worker would fan out only the first
      // payload. The script is a single Redis operation across API replicas.
      await mergeDurableChallengeIds(queue, jobId, topologyChallengeIds);
    }
    const outcome = existing ? "coalesced" : "queued";
    observeParticipantInvalidation(outcome);
    return outcome;
  } catch (err) {
    // The durable queue transition has already committed when this helper is
    // called. Participant refresh is best effort, so a Valkey/BullMQ outage
    // must not turn a successful operational action into a 500 (H29/H38).
    observeParticipantInvalidation("dropped");
    console.error(`[queue] participant invalidation for challenge ${challengeId} dropped`, err);
    return "dropped";
  } finally {
    participantInvalidationJobsInFlight.delete(jobId);
  }
}

export const QUEUE_PARTICIPANT_INVALIDATIONS = "queue-participant-invalidations";
const participantInvalidationJobsInFlight = new Set<string>();

/** Queue row captured before an account/project deletion removes it. */
export type DeletedQueueEntryNotification = {
  id: number;
  challengeId: number;
  repoId: number;
  fixtureMarker: boolean | null;
};

/**
 * Publish deletion events after the owning transaction commits. The row no
 * longer exists, so callers must resolve its marker and ids before deleting;
 * the participant worker then re-reads the surviving group membership.
 */
export async function notifyDeletedQueueEntries(
  entries: readonly DeletedQueueEntryNotification[],
): Promise<void> {
  if (entries.length === 0) return;
  await Promise.all(
    entries.map((entry) =>
      broadcastQueueEventWithMarker(entry.fixtureMarker, EVENTS.QUEUE_ENTRY_CHANGED, {
        id: entry.id,
        challenge_id: entry.challengeId,
        repo_id: entry.repoId,
        deleted: true,
      }),
    ),
  );
  const challengeIds = [...new Set(entries.map((entry) => entry.challengeId))];
  let groups: Map<number, number> | undefined;
  try {
    const { rows } = await pool.query<{ challenge_id: number; queue_group_id: number }>(
      `SELECT challenge_id, queue_group_id FROM queue_group_challenges
        WHERE challenge_id = ANY($1::int[])`,
      [challengeIds],
    );
    groups = new Map(rows.map((row) => [Number(row.challenge_id), Number(row.queue_group_id)]));
  } catch (err) {
    console.error("[queue] unable to resolve deleted-entry invalidation groups", err);
  }
  await Promise.all(
    challengeIds.map((id) =>
      notifyChallengeQueueChanged(
        pool,
        id,
        undefined,
        [],
        groups ? (groups.get(id) ?? null) : undefined,
      ),
    ),
  );
}

export type QueueTopologyInvalidation = {
  /** Queue groups before the topology mutation committed. */
  oldQueueGroupIds: readonly number[];
  /** Queue groups after the topology mutation committed. */
  newQueueGroupIds: readonly number[];
  /** Challenges present in the affected groups before the mutation. */
  oldChallengeIds: readonly number[];
  /** Challenges present in the affected groups after the mutation. */
  newChallengeIds: readonly number[];
};

/**
 * Queue topology changes can affect participants on both sides of a move:
 * changing a room's serving group changes the old queue's possible rooms as
 * well as the new queue's, and merging/splitting changes the queue key itself.
 * Callers take both snapshots inside their transaction and invoke this only
 * after commit. The group lookup here picks up challenges that stayed in a
 * surviving group; the snapshot challenge ids also cover groups that were
 * deleted or whose memberships moved during the transaction.
 *
 * `notifyChallengeQueueChanged` resolves each challenge to its current group,
 * while the source-group hint keeps an orphaned challenge's old queue from
 * losing its invalidation. Calls for several challenges in one shared group
 * retain the one delayed BullMQ job/coalescing contract.
 */
export async function notifyQueueTopologyChanged(
  client: Queryable,
  topology: QueueTopologyInvalidation,
): Promise<void> {
  const oldQueueGroupIds = [...new Set(topology.oldQueueGroupIds)].filter(Number.isFinite);
  const newQueueGroupIds = [...new Set(topology.newQueueGroupIds)].filter(Number.isFinite);
  const queueGroupIds = [...new Set([...oldQueueGroupIds, ...newQueueGroupIds])];
  const challengeIds = new Set(
    [...topology.oldChallengeIds, ...topology.newChallengeIds].filter(Number.isFinite),
  );

  let currentGroups: Map<number, number> | undefined;
  let groupsWithMembers = new Set<number>();
  if (queueGroupIds.length > 0 || challengeIds.size > 0) {
    try {
      const { rows } = await client.query<{ challenge_id: number; queue_group_id: number }>(
        `SELECT challenge_id, queue_group_id
           FROM queue_group_challenges
          WHERE queue_group_id = ANY($1::int[]) OR challenge_id = ANY($2::int[])`,
        [queueGroupIds, [...challengeIds]],
      );
      currentGroups = new Map(
        rows.map((row) => [Number(row.challenge_id), Number(row.queue_group_id)]),
      );
      groupsWithMembers = new Set(rows.map((row) => Number(row.queue_group_id)));
      for (const row of rows) {
        if (queueGroupIds.includes(Number(row.queue_group_id)))
          challengeIds.add(Number(row.challenge_id));
      }
    } catch (err) {
      // A fresh lookup inside each notification keeps the existing best-effort
      // behavior if the batched lookup fails after the topology write commits.
      console.error("[queue] unable to resolve topology invalidation groups", err);
    }
  }

  const allGroupIds = [...new Set([...oldQueueGroupIds, ...newQueueGroupIds])];
  const topologyChallengeIds = [...challengeIds];
  await Promise.all(
    allGroupIds.length > 0
      ? [...challengeIds].flatMap((challengeId) =>
          allGroupIds.map((groupId) =>
            notifyChallengeQueueChanged(
              client,
              challengeId,
              groupId,
              topologyChallengeIds,
              currentGroups === undefined
                ? undefined
                : (currentGroups.get(challengeId) ??
                    (groupsWithMembers.has(groupId) ? groupId : null)),
            ),
          ),
        )
      : [...challengeIds].map((challengeId) =>
          notifyChallengeQueueChanged(
            client,
            challengeId,
            undefined,
            [],
            currentGroups?.get(challengeId) ?? (currentGroups ? null : undefined),
          ),
        ),
  );
}

/**
 * A topology mutation can leave the changed challenge temporarily
 * ungrouped while its source group still serves siblings. Include that
 * challenge's own entries in the source-group fan-out, but only when its
 * marker and enterprise still match the validated group. This preserves
 * the participant refresh without widening the fixture boundary.
 */
async function invalidationChallengeIds(
  groupId: number,
  changedChallengeIds: readonly number[],
  fixtureMarker: boolean,
): Promise<number[]> {
  const challengeIds = (
    await pool.query<{ challenge_id: number }>(
      `SELECT challenge_id
         FROM queue_group_challenges
        WHERE queue_group_id = $1`,
      [groupId],
    )
  ).rows.map((row) => Number(row.challenge_id));
  const relatedIds = [...new Set(changedChallengeIds.filter(Number.isFinite))].filter(
    (id) => !challengeIds.includes(id),
  );
  if (relatedIds.length === 0) return challengeIds;
  const { rows: relatedRows } = await pool.query<{ id: number }>(
    `SELECT c.id
       FROM challenges c
       JOIN sponsors s ON s.id = c.author
       JOIN queue_groups qg ON qg.id = $2
      WHERE c.id = ANY($1::int[])
        AND c.is_test_account = $3
        AND s.enterprise_id = qg.enterprise_id`,
    [relatedIds, groupId, fixtureMarker],
  );
  return [...challengeIds, ...relatedRows.map((row) => Number(row.id))];
}

async function affectedParticipantIds(challengeIds: number[], fixtureMarker: boolean) {
  const { rows } = await pool.query<{ user_id: number }>(
    `SELECT DISTINCT members.user_id
       FROM queue_entries qe
       JOIN challenges c
         ON c.id = qe.challenge_id
        AND c.is_test_account = $2
       JOIN repos r
         ON r.id = qe.repo_id
        AND r.is_test_account = $2
       JOIN (${REPO_MEMBER_RELATION_SQL}) members ON members.repo_id = qe.repo_id
       JOIN users u ON u.id = members.user_id
      WHERE qe.challenge_id = ANY($1::int[])
        AND u.is_test_account = $2
        AND u.account_state = 'active'
        AND u.anonymized_at IS NULL`,
    [challengeIds, fixtureMarker],
  );
  return rows;
}

function observeDegradedBroadcasts(results: readonly unknown[]): void {
  const degraded = results.filter((result) => result === null).length;
  if (degraded === 0) return;
  for (let i = 0; i < degraded; i++) observeParticipantInvalidation("degraded");
  if (degraded === results.length) observeParticipantInvalidation("dropped");
}

/** H38 (#544): worker-side fan-out, deliberately outside queue transition requests. */
export async function publishChallengeQueueInvalidation(
  challengeId: number,
  queueGroupId?: number,
  relatedChallengeIds: readonly number[] = [],
): Promise<void> {
  // Jobs carry the group id captured when the transition committed. A merge,
  // split, room reassignment, or deletion may have made that id stale by the
  // time BullMQ drains it, so always prefer the challenge's current group and
  // only use the explicit id when it still has members.
  const groupId = await resolveInvalidationGroupId(pool, challengeId, queueGroupId);
  if (groupId == null) return;
  const fixtureMarker = await queueFixtureMarker(pool, "queueGroup", groupId);
  if (fixtureMarker === null) return;
  const challengeIds = await invalidationChallengeIds(
    groupId,
    [challengeId, ...relatedChallengeIds],
    fixtureMarker,
  );
  if (challengeIds.length === 0) return;
  const rows = await affectedParticipantIds(challengeIds, fixtureMarker);
  const results = await Promise.all(
    rows.map((row: { user_id: number }) =>
      broadcast(`${SSE_TOPICS.USER_PREFIX}${row.user_id}`, EVENTS.USER_QUEUE_CHANGED, {
        challengeId,
        queueGroupId: groupId,
      }),
    ),
  );
  observeDegradedBroadcasts(results);
}

registerWorker(
  QUEUE_PARTICIPANT_INVALIDATIONS,
  async (job: Job<ParticipantInvalidationJobData>) => {
    await publishChallengeQueueInvalidation(
      job.data.challengeId,
      job.data.queueGroupId,
      job.data.challengeIds,
    );
  },
);

/**
 * H46: free-text message from staff / a sponsor rep to one team, sent over the
 * same mandatory `queue` category the calls use — the point is to be able to
 * reach a team back (e.g. "come back to room 2, we have a question about your
 * demo"), so it must not be silenceable by notification preferences.
 * Returns how many recipients it reached.
 */
export async function notifyTeamMessage(
  client: Queryable,
  params: {
    entryId: number;
    challengeId: number;
    repoId: number;
    senderName: string;
    message: string;
    /** Marker already verified in the caller's scope check. */
    fixtureMarker?: boolean;
  },
): Promise<number> {
  const fixtureMarker =
    params.fixtureMarker ?? (await queueFixtureMarker(client, "entry", params.entryId));
  if (fixtureMarker === null) return 0;
  const memberIds = await repoMemberIds(client, params.repoId, fixtureMarker);
  if (memberIds.length === 0) return 0;

  const { challengeName, teamName, nameById } = await loadNotifyContext(client, {
    challengeId: params.challengeId,
    repoId: params.repoId,
    memberIds,
  });

  const payload = {
    entryId: params.entryId,
    challengeId: params.challengeId,
    message: params.message,
    senderName: params.senderName,
  };
  await notifyMany(
    client,
    memberIds.map((userId) => ({
      userId,
      category: "queue",
      payload: {
        ...payload,
        template: "queue.message",
        vars: {
          name: nameById.get(userId) ?? "",
          teamName,
          challengeName,
          senderName: params.senderName,
          message: params.message,
        },
      },
      fixtureMarker,
    })),
  );
  await Promise.all(
    memberIds.map((userId) =>
      broadcast(`${SSE_TOPICS.USER_PREFIX}${userId}`, EVENTS.USER_QUEUE_MESSAGE, payload),
    ),
  );
  return memberIds.length;
}

/** Notify participants whose queues are affected by a room-level change. */
export async function notifyRoomQueueChanged(
  client: Queryable,
  roomId: number,
  knownMarker?: boolean | null,
): Promise<void> {
  // H46: a room serves a queue_group, so a room-level change affects every
  // challenge feeding that group — one today, 1..N once groups are merged.
  // `knownMarker` is the marker the caller's transaction already verified.
  const fixtureMarker =
    knownMarker === undefined ? await queueFixtureMarker(client, "room", roomId) : knownMarker;
  if (fixtureMarker === null) return;
  const { rows } = await client.query<{ challenge_id: number; queue_group_id: number }>(
    `SELECT qgc.challenge_id, qgc.queue_group_id
       FROM room_queue_groups rqg
       JOIN queue_group_challenges qgc ON qgc.queue_group_id = rqg.queue_group_id
       JOIN challenges c ON c.id = qgc.challenge_id AND c.is_test_account = $2
      WHERE rqg.room_id = $1 ORDER BY qgc.challenge_id`,
    [roomId, fixtureMarker],
  );
  await Promise.all(
    rows.map(({ challenge_id, queue_group_id }) =>
      notifyChallengeQueueChanged(client, challenge_id, undefined, [], queue_group_id),
    ),
  );
}
