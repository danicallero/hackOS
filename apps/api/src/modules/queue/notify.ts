import { randomUUID } from "node:crypto";
import { setTimeout as sleep } from "node:timers/promises";
import { CAPABILITIES } from "@hackos/shared/capabilities";
import { EVENTS, SSE_TOPICS } from "@hackos/shared/events";
import {
  type LocalizedRoom,
  resolveMirroredText,
  resolveRoom,
} from "@hackos/shared/localized-text";
import type { I18nText } from "@hackos/shared/questions";
import type { Job } from "bullmq";
import type { Queryable } from "../../db/pool.js";
import { pool } from "../../db/pool.js";
import { requestLiveActivitySync } from "../../lib/live-activities-kick.js";
import { getQueue, registerWorker } from "../../lib/queues.js";
import { broadcast } from "../../lib/sse.js";
import { observeParticipantInvalidation } from "../../runtime/metrics.js";
import { type NotifyOptions, notifyMany, QUEUE_STAFF_CATEGORY } from "../notifications/service.js";
import { normalizeLanguage } from "../notifications/templates.js";
import { broadcastQueueEventWithMarker, queueFixtureMarker } from "./broadcast.js";
import { REPO_MEMBER_RELATION_SQL } from "./membership.js";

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

export interface NotifiedPerson {
  name: string | null;
  language: string | null;
}

/** H50: a notification names the room in its reader's language. */
export const roomFor = (room: LocalizedRoom, person: { language: string | null } | undefined) =>
  resolveRoom(room, normalizeLanguage(person?.language));

export interface ChallengeTitle {
  title: string;
  title_i18n: I18nText | null;
}

/** H50: and the challenge too. */
export const challengeNameFor = (
  challenge: ChallengeTitle | undefined,
  person: { language: string | null } | undefined,
) =>
  challenge
    ? resolveMirroredText(
        challenge.title,
        challenge.title_i18n,
        normalizeLanguage(person?.language),
      )
    : "";

async function loadNotifyContext(
  client: Queryable,
  params: { challengeId: number; repoId: number; memberIds: number[] },
): Promise<{
  challenge: ChallengeTitle | undefined;
  teamName: string;
  people: Map<number, NotifiedPerson>;
}> {
  const { rows: ctxRows } = await client.query<ChallengeTitle & { team_name: string }>(
    `SELECT c.title, c.title_i18n, r.name AS team_name FROM challenges c, repos r
      WHERE c.id = $1 AND r.id = $2`,
    [params.challengeId, params.repoId],
  );
  const challenge = ctxRows[0];
  const teamName = challenge?.team_name ?? "";

  const { rows: userRows } = await client.query(
    `SELECT id, name, language FROM users
      WHERE id = ANY($1)
        AND account_state = 'active'`,
    [params.memberIds],
  );
  const people = new Map<number, NotifiedPerson>(
    userRows.map((u: NotifiedPerson & { id: number }) => [u.id, u]),
  );

  return { challenge, teamName, people };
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
 * Merged inside Redis because queue workers run in several processes and concurrent
 * `Job.updateData` calls can lose one side of the union.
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
 * Inputs can be stale for direct or deferred callers, so the entry is re-read and locked:
 * a call or pre-call must never describe a row that has moved on.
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
 * H29: the push that reaches staff with the app in the background. Turning it on needs a queue
 * capability, but the choice outlives the role, so each push asks again who works this room: the
 * same people who see it in their queues (`accessibleRoomIds`).
 */
export async function staffNotices(
  client: Queryable,
  params: {
    template: "queue.staff.called" | "queue.staff.enter";
    entryId: number;
    roomId: number | null;
    room: LocalizedRoom;
    teamName: string;
    challenge: ChallengeTitle | undefined;
    fixtureMarker: boolean;
  },
): Promise<NotifyOptions[]> {
  const { rows } = await client.query<{ user_id: number; language: string | null }>(
    `SELECT DISTINCT np.user_id, u.language
       FROM notification_preferences np
       JOIN users u ON u.id = np.user_id
      WHERE np.category = $1 AND np.channel = 'push' AND np.enabled = true
        AND u.account_state = 'active'
        AND u.is_test_account = $2
        AND EXISTS (SELECT 1 FROM user_effective_capabilities uec
                     WHERE uec.user_id = u.id
                       AND (uec.capability = ANY($3::text[])
                            OR (uec.capability = $4
                                AND EXISTS (SELECT 1 FROM rooms rm
                                              JOIN sponsors s ON s.enterprise_id = rm.enterprise_id
                                             WHERE rm.id = $5 AND s.user_id = u.id))))`,
    [
      QUEUE_STAFF_CATEGORY,
      params.fixtureMarker,
      [CAPABILITIES.QUEUE_OPERATE, CAPABILITIES.QUEUE_ADMIN, CAPABILITIES.ADMIN_ALL],
      CAPABILITIES.JUDGE_PANEL,
      params.roomId,
    ],
  );
  return rows.map((person) => ({
    userId: person.user_id,
    category: QUEUE_STAFF_CATEGORY,
    channels: ["push"],
    payload: {
      entryId: params.entryId,
      roomId: params.roomId,
      template: params.template,
      vars: {
        teamName: params.teamName,
        challengeName: challengeNameFor(params.challenge, person),
        roomName: roomFor(params.room, person).name,
      },
    },
    fixtureMarker: params.fixtureMarker,
  }));
}

/** H29, H38: `queue` is a mandatory category, so preferences cannot silence a call. */
export async function notifyTeamCalled(client: Queryable, params: TeamCalledParams): Promise<void> {
  const publish = await prepareTeamCalled(client, params);
  await publish();
}

type TeamCalledParams = {
  entryId: number;
  challengeId: number;
  repoId: number;
  roomId: number;
  room: LocalizedRoom;
  /** Marker already verified in the caller's transaction. */
  fixtureMarker?: boolean;
};

/**
 * H29, H38: enqueues on the caller's client and returns the realtime half as a thunk to run
 * after commit, so a slow Valkey/BullMQ never holds locks and clients never refetch
 * uncommitted state.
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

  const { challenge, teamName, people } = await loadNotifyContext(client, {
    challengeId: params.challengeId,
    repoId: params.repoId,
    memberIds,
  });

  const payload = {
    entryId: params.entryId,
    challengeId: params.challengeId,
    roomId: params.roomId,
  };
  await notifyMany(client, [
    ...memberIds.map((userId) => {
      const person = people.get(userId);
      const room = roomFor(params.room, person);
      return {
        userId,
        category: "queue",
        payload: {
          ...payload,
          projectId: params.repoId,
          roomName: room.name,
          roomLocation: room.location,
          template: "queue.called",
          vars: {
            name: person?.name ?? "",
            teamName,
            challengeName: challengeNameFor(challenge, person),
            roomName: room.name,
            locationPrefix: room.location ? `${room.location}. ` : "",
          },
        },
        fixtureMarker,
      };
    }),
    ...(await staffNotices(client, {
      template: "queue.staff.called",
      entryId: params.entryId,
      roomId: params.roomId,
      room: params.room,
      teamName,
      challenge,
      fixtureMarker,
    })),
  ]);

  const eventPayload = {
    ...payload,
    roomName: params.room.name,
    roomNameI18n: params.room.name_i18n ?? null,
    roomLocation: params.room.location ?? null,
  };
  return async () => {
    await Promise.all([
      ...memberIds.map((userId) =>
        broadcast(`${SSE_TOPICS.USER_PREFIX}${userId}`, EVENTS.USER_QUEUE_CALLED, eventPayload),
      ),
      // #966
      requestLiveActivitySync(),
      broadcastQueueEventWithMarker(fixtureMarker, EVENTS.QUEUE_TEAM_CALLED, {
        ...eventPayload,
        teamName,
      }),
    ]);
  };
}

/** H38 */
export type PreCallNotification = {
  entryId: number;
  challengeId: number;
  repoId: number;
  etaMinutes: number;
};

/**
 * H38. The caller holds the locks and has just claimed these entries. Returns the SSE
 * push as a thunk to run after commit.
 */
export async function prepareTeamPreCalls(
  client: Queryable,
  requested: readonly PreCallNotification[],
  fixtureMarker: boolean,
): Promise<() => Promise<void>> {
  const nothing = async () => {};
  let teams = requested;
  if (teams.length === 0) return nothing;
  // Never notify for a row that is no longer waiting with its warning marker.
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

  const { rows: challengeRows } = await client.query<ChallengeTitle & { id: number }>(
    `SELECT id, title, title_i18n FROM challenges WHERE id = ANY($1::int[])`,
    [[...new Set(teams.map((team) => team.challengeId))]],
  );
  const { rows: repoRows } = await client.query<{ id: number; name: string }>(
    `SELECT id, name FROM repos WHERE id = ANY($1::int[])`,
    [repoIds],
  );
  const { rows: userRows } = await client.query<NotifiedPerson & { id: number }>(
    `SELECT id, name, language FROM users
      WHERE id = ANY($1::int[]) AND account_state = 'active'`,
    [[...new Set(memberRows.map((row) => Number(row.user_id)))]],
  );
  const challenges = new Map(challengeRows.map((row) => [Number(row.id), row]));
  const teamName = new Map(repoRows.map((row) => [Number(row.id), row.name]));
  const people = new Map(userRows.map((row) => [Number(row.id), row]));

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
          projectId: team.repoId,
          template: "queue.precall",
          vars: {
            name: people.get(userId)?.name ?? "",
            teamName: teamName.get(team.repoId) ?? "",
            challengeName: challengeNameFor(challenges.get(team.challengeId), people.get(userId)),
            etaMinutes: String(team.etaMinutes),
          },
        },
        fixtureMarker,
      };
    }),
  );
  // "queue" is the mandatory category: preferences cannot silence it.
  await notifyMany(client, items);
  return async () => {
    await Promise.all(
      pushes.map(({ userId, payload }) =>
        broadcast(`${SSE_TOPICS.USER_PREFIX}${userId}`, EVENTS.USER_QUEUE_PRECALL, payload),
      ),
    );
  };
}

/** A stale or emptied group id has no safe recipient set and is dropped. */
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
 * H38: the event carries only the challenge id; clients refetch their own read model
 * instead of receiving other teams' data.
 */
export async function notifyChallengeQueueChanged(
  client: Queryable,
  challengeId: number,
  requestedGroupId?: number,
  relatedChallengeIds: readonly number[] = [],
  resolvedGroupHint?: number | null,
): Promise<"queued" | "coalesced" | "dropped"> {
  // #966, H38
  await requestLiveActivitySync();
  const queue = getQueue(QUEUE_PARTICIPANT_INVALIDATIONS);
  let queueGroupId: number | null = null;
  try {
    queueGroupId =
      resolvedGroupHint === undefined
        ? await resolveInvalidationGroupId(client, challengeId, requestedGroupId)
        : resolvedGroupHint;
  } catch (err) {
    // The transition has already committed, so a failed lookup falls back to the
    // challenge-scoped debounce key instead of failing the request.
    console.error(`[queue] unable to resolve invalidation group for challenge ${challengeId}`, err);
  }
  const jobId = queueGroupId == null ? `challenge-${challengeId}` : `group-${queueGroupId}`;
  const topologyChallengeIds =
    requestedGroupId == null
      ? []
      : [...new Set([challengeId, ...relatedChallengeIds].filter(Number.isFinite))];
  const token = randomUUID();
  try {
    await queue.add(
      "challenge-changed",
      {
        challengeId,
        token,
        ...(queueGroupId == null ? {} : { queueGroupId }),
        ...(topologyChallengeIds.length > 1 ? { challengeIds: topologyChallengeIds } : {}),
      },
      {
        // H38, #544: one delayed job per queue group is the debounce window.
        jobId,
        delay: 250,
        removeOnComplete: true,
        removeOnFail: true,
      },
    );
    if (topologyChallengeIds.length > 1) {
      // BullMQ ignores the data of a duplicate jobId, so a topology snapshot must be merged
      // into the existing job or the worker would fan out only the first payload.
      await mergeDurableChallengeIds(queue, jobId, topologyChallengeIds);
    }
    const stored = await queue.getJob(jobId);
    const outcome = stored && stored.data.token !== token ? "coalesced" : "queued";
    observeParticipantInvalidation(outcome);
    return outcome;
  } catch (err) {
    // H29, H38: the transition has committed, so a Valkey/BullMQ outage must not turn it
    // into a 500.
    observeParticipantInvalidation("dropped");
    console.error(`[queue] participant invalidation for challenge ${challengeId} dropped`, err);
    return "dropped";
  }
}

export const QUEUE_PARTICIPANT_INVALIDATIONS = "queue-participant-invalidations";

/** The queue row no longer exists when this is published. */
export type DeletedQueueEntryNotification = {
  id: number;
  challengeId: number;
  repoId: number;
  fixtureMarker: boolean | null;
};

/** Callers resolve marker and ids before deleting; publish after commit. */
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
  oldQueueGroupIds: readonly number[];
  newQueueGroupIds: readonly number[];
  oldChallengeIds: readonly number[];
  newChallengeIds: readonly number[];
};

/**
 * Topology changes affect participants on both sides of a move. Callers take both
 * snapshots inside their transaction and call this after commit; snapshot challenge ids
 * cover groups that were deleted or emptied.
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
      // The topology write has committed; each notification below retries the lookup itself.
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
 * A challenge left temporarily ungrouped still needs its refresh, only while its marker
 * and enterprise match the group, so the fixture boundary is not widened.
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
       JOIN queue_groups qg ON qg.id = $2
      WHERE c.id = ANY($1::int[])
        AND c.is_test_account = $3
        AND c.enterprise_id = qg.enterprise_id`,
    [relatedIds, groupId, fixtureMarker],
  );
  return [...challengeIds, ...relatedRows.map((row) => Number(row.id))];
}

export async function affectedParticipantIds(
  challengeIds: number[],
  fixtureMarker: boolean,
): Promise<number[]> {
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
        AND u.account_state = 'active'`,
    [challengeIds, fixtureMarker],
  );
  return rows.map((row) => row.user_id);
}

const REFRESH_BATCH = 50;
const REFRESH_PAUSE_MS = 250;

/** Every phone reads its queues again on this event, so a whole event is told over a few seconds. */
export async function broadcastQueueChanged(
  userIds: readonly number[],
  data: { challengeId?: number; queueGroupId?: number },
): Promise<unknown[]> {
  const results: unknown[] = [];
  for (let start = 0; start < userIds.length; start += REFRESH_BATCH) {
    if (start > 0) await sleep(REFRESH_PAUSE_MS);
    results.push(
      ...(await Promise.all(
        userIds
          .slice(start, start + REFRESH_BATCH)
          .map((userId) =>
            broadcast(`${SSE_TOPICS.USER_PREFIX}${userId}`, EVENTS.USER_QUEUE_CHANGED, data),
          ),
      )),
    );
  }
  return results;
}

function observeDegradedBroadcasts(results: readonly unknown[]): void {
  const degraded = results.filter((result) => result === null).length;
  if (degraded === 0) return;
  for (let i = 0; i < degraded; i++) observeParticipantInvalidation("degraded");
  if (degraded === results.length) observeParticipantInvalidation("dropped");
}

/** H38, #544 */
export async function publishChallengeQueueInvalidation(
  challengeId: number,
  queueGroupId?: number,
  relatedChallengeIds: readonly number[] = [],
): Promise<void> {
  // The job's group id may be stale by drain time (merge, split, reassignment, deletion).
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
  const people = await affectedParticipantIds(challengeIds, fixtureMarker);
  const results = await broadcastQueueChanged(people, { challengeId, queueGroupId: groupId });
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

/** H46: uses the mandatory `queue` category so preferences cannot silence a call-back. */
export async function notifyTeamMessage(
  client: Queryable,
  params: {
    entryId: number;
    challengeId: number;
    repoId: number;
    senderId: number;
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

  const { challenge, teamName, people } = await loadNotifyContext(client, {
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
        projectId: params.repoId,
        actorId: params.senderId,
        template: "queue.message",
        vars: {
          name: people.get(userId)?.name ?? "",
          teamName,
          challengeName: challengeNameFor(challenge, people.get(userId)),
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

export async function notifyRoomQueueChanged(
  client: Queryable,
  roomId: number,
  knownMarker?: boolean | null,
): Promise<void> {
  // H46
  const fixtureMarker =
    knownMarker === undefined ? await queueFixtureMarker(client, "room", roomId) : knownMarker;
  if (fixtureMarker === null) return;
  const { rows } = await client.query<{ challenge_id: number; queue_group_id: number }>(
    `SELECT qgc.challenge_id, qgc.queue_group_id
       FROM rooms rm
       JOIN queue_group_challenges qgc ON qgc.queue_group_id = rm.queue_group_id
       JOIN challenges c ON c.id = qgc.challenge_id AND c.is_test_account = $2
      WHERE rm.id = $1 ORDER BY qgc.challenge_id`,
    [roomId, fixtureMarker],
  );
  await Promise.all(
    rows.map(({ challenge_id, queue_group_id }) =>
      notifyChallengeQueueChanged(client, challenge_id, undefined, [], queue_group_id),
    ),
  );
}
