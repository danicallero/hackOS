import { pool } from "../../src/db/pool.js";
import { createUser } from "../helpers.js";

/** Direct SQL inserts: other modules' routes are out of scope. */

export async function createChallenge(
  overrides: Partial<{
    title: string;
    judgingPanelCriteria: unknown;
    eventKey: string;
  }> = {},
): Promise<number> {
  const ownerId = await createUser();
  const enterprise = await pool.query(
    `INSERT INTO enterprises (name, event_key) VALUES ($1, COALESCE($2, current_edition()))
     RETURNING id`,
    [`ent-${crypto.randomUUID()}`, overrides.eventKey ?? null],
  );
  const sponsor = await pool.query(
    `INSERT INTO sponsors (enterprise_id, user_id) VALUES ($1, $2) RETURNING id`,
    [enterprise.rows[0].id, ownerId],
  );
  const { rows } = await pool.query(
    `INSERT INTO challenges (author, title, judging_panel_criteria)
     VALUES ($1, $2, $3) RETURNING id`,
    [
      sponsor.rows[0].id,
      overrides.title ?? `Challenge ${crypto.randomUUID().slice(0, 8)}`,
      overrides.judgingPanelCriteria ? JSON.stringify(overrides.judgingPanelCriteria) : null,
    ],
  );
  return rows[0].id;
}

/** One enterprise, the only valid shape for a shared queue group. */
export async function createEnterpriseChallenges(
  count: number,
  /** Index-aligned with the challenges; omit for panel-less ones. */
  panels: unknown[][] = [],
): Promise<{ enterpriseId: number; repId: number; challengeIds: number[] }> {
  const repId = await createUser();
  const enterprise = await pool.query(`INSERT INTO enterprises (name) VALUES ($1) RETURNING id`, [
    `ent-${crypto.randomUUID()}`,
  ]);
  const enterpriseId = Number(enterprise.rows[0].id);
  const sponsor = await pool.query(
    `INSERT INTO sponsors (enterprise_id, user_id) VALUES ($1, $2) RETURNING id`,
    [enterpriseId, repId],
  );
  const challengeIds: number[] = [];
  for (let i = 0; i < count; i++) {
    const { rows } = await pool.query(
      `INSERT INTO challenges (author, title, judging_panel_criteria)
       VALUES ($1, $2, $3) RETURNING id`,
      [
        sponsor.rows[0].id,
        `Challenge ${i + 1} ${crypto.randomUUID().slice(0, 8)}`,
        panels[i] ? JSON.stringify(panels[i]) : null,
      ],
    );
    challengeIds.push(Number(rows[0].id));
  }
  return { enterpriseId, repId, challengeIds };
}

/** H46: a room's own waiting capacity lives in its link to a queue, so it waits for the link. */
const ownWaitingCapacity = new Map<number, number>();

async function applyOwnWaitingCapacity(roomId: number): Promise<void> {
  const capacity = ownWaitingCapacity.get(roomId);
  if (capacity === undefined) return;
  await pool.query(`UPDATE room_queue_groups SET max_in_waiting_area = $2 WHERE room_id = $1`, [
    roomId,
    capacity,
  ]);
}

export async function createRoom(
  overrides: Partial<{
    name: string;
    isPaused: boolean;
    maxInWaitingArea: number;
  }> = {},
): Promise<number> {
  const name = overrides.name ?? `Room ${crypto.randomUUID().slice(0, 8)}`;
  const { rows } = await pool.query(`INSERT INTO rooms (name) VALUES ($1) RETURNING id`, [name]);
  const roomId = rows[0].id;
  await pool.query(`INSERT INTO room_queue_state (room_id, is_paused) VALUES ($1, $2)`, [
    roomId,
    overrides.isPaused ?? false,
  ]);
  ownWaitingCapacity.delete(roomId);
  if (overrides.maxInWaitingArea !== undefined) {
    ownWaitingCapacity.set(roomId, overrides.maxInWaitingArea);
  }
  return roomId;
}

/**
 * `room_queue_groups_enterprise_guard` requires the room to be pooled into the group's
 * enterprise first.
 */
export async function assignChallengeToRoom(roomId: number, challengeId: number): Promise<void> {
  await pool.query(
    `INSERT INTO room_enterprises (room_id, enterprise_id)
     SELECT $1, qg.enterprise_id
       FROM queue_group_challenges qgc
       JOIN queue_groups qg ON qg.id = qgc.queue_group_id
      WHERE qgc.challenge_id = $2
     ON CONFLICT (room_id) DO UPDATE SET enterprise_id = EXCLUDED.enterprise_id`,
    [roomId, challengeId],
  );
  await pool.query(
    `INSERT INTO room_queue_groups (room_id, queue_group_id)
     SELECT $1, qgc.queue_group_id FROM queue_group_challenges qgc WHERE qgc.challenge_id = $2
     ON CONFLICT DO NOTHING`,
    [roomId, challengeId],
  );
  await applyOwnWaitingCapacity(roomId);
}

export async function queueGroupOf(challengeId: number): Promise<number> {
  const { rows } = await pool.query(
    `SELECT queue_group_id FROM queue_group_challenges WHERE challenge_id = $1`,
    [challengeId],
  );
  return Number(rows[0].queue_group_id);
}

/** `skipPooling` is for tests of the enterprise guard itself. */
export async function assignQueueGroupToRoom(
  roomId: number,
  queueGroupId: number,
  options: { skipPooling?: boolean } = {},
): Promise<void> {
  if (!options.skipPooling) {
    await pool.query(
      `INSERT INTO room_enterprises (room_id, enterprise_id)
       SELECT $1, qg.enterprise_id FROM queue_groups qg WHERE qg.id = $2
       ON CONFLICT (room_id) DO UPDATE SET enterprise_id = EXCLUDED.enterprise_id`,
      [roomId, queueGroupId],
    );
  }
  await pool.query(
    `INSERT INTO room_queue_groups (room_id, queue_group_id) VALUES ($1, $2)
     ON CONFLICT (room_id) DO UPDATE SET queue_group_id = EXCLUDED.queue_group_id`,
    [roomId, queueGroupId],
  );
  await applyOwnWaitingCapacity(roomId);
}

export async function poolRoomToEnterprise(roomId: number, enterpriseId: number): Promise<void> {
  await pool.query(
    `INSERT INTO room_enterprises (room_id, enterprise_id) VALUES ($1, $2)
     ON CONFLICT (room_id) DO UPDATE SET enterprise_id = EXCLUDED.enterprise_id`,
    [roomId, enterpriseId],
  );
}

/** Builds an N>1 group directly in SQL, without going through the merge endpoint. */
export async function mergeChallengesIntoOneGroup(challengeIds: number[]): Promise<number> {
  const [primary, ...rest] = challengeIds;
  const { rows } = await pool.query(
    `SELECT queue_group_id FROM queue_group_challenges WHERE challenge_id = $1`,
    [primary],
  );
  const groupId = Number(rows[0].queue_group_id);
  for (const challengeId of rest) {
    await pool.query(
      `UPDATE queue_group_challenges SET queue_group_id = $1 WHERE challenge_id = $2`,
      [groupId, challengeId],
    );
  }
  return groupId;
}

export async function addChallengeJudge(challengeId: number, userId: number): Promise<number> {
  const { rows } = await pool.query(
    `INSERT INTO enterprise_judges (enterprise_id, user_id)
     SELECT author.enterprise_id, $2
       FROM challenges c JOIN sponsors author ON author.id = c.author
      WHERE c.id = $1
     ON CONFLICT (enterprise_id, user_id) DO NOTHING
     RETURNING enterprise_id`,
    [challengeId, userId],
  );
  return rows[0]?.enterprise_id;
}

export async function createRepoWithTeam(
  memberIds?: number[],
  name?: string,
): Promise<{ repoId: number; memberIds: number[] }> {
  const members = memberIds ?? [await createUser()];
  const { rows } = await pool.query(`INSERT INTO repos (name) VALUES ($1) RETURNING id`, [
    name ?? `repo-${crypto.randomUUID().slice(0, 8)}`,
  ]);
  const repoId = rows[0].id;
  for (const userId of members) {
    await pool.query(`INSERT INTO submissions (repo_id, user_id) VALUES ($1, $2)`, [
      repoId,
      userId,
    ]);
  }
  return { repoId, memberIds: members };
}

/** Bypasses the enqueue endpoint. */
export async function enqueueRepo(
  challengeId: number,
  repoId: number,
  position: number,
): Promise<number> {
  const { rows } = await pool.query(
    `INSERT INTO queue_entries (challenge_id, repo_id, status, position)
     VALUES ($1, $2, 'waiting', $3) RETURNING id`,
    [challengeId, repoId, position],
  );
  return rows[0].id;
}

/** H38: teams only see their places once the judging has started. Negative minutes are the past. */
export async function judgingStartsIn(minutes: number | null): Promise<void> {
  await pool.query(
    `UPDATE queue_settings SET schedule_start_at = now() + make_interval(mins => $1) WHERE id = 1`,
    [minutes],
  );
}

export async function getEntry(entryId: number) {
  const { rows } = await pool.query(`SELECT * FROM queue_entries WHERE id = $1`, [entryId]);
  return rows[0];
}

export async function roomRow(roomId: number) {
  const { rows } = await pool.query(`SELECT * FROM rooms WHERE id = $1`, [roomId]);
  return rows[0];
}

export async function historyRows(entryId: number, action?: string) {
  const { rows } = await pool.query(
    `SELECT * FROM queue_history WHERE queue_entry_id = $1 ${action ? "AND action = $2" : ""} ORDER BY id ASC`,
    action ? [entryId, action] : [entryId],
  );
  return rows;
}

/**
 * sse.ts INCRs `sse:seq:<topic>` once per broadcast, so the delta counts broadcasts
 * (plan/07 invariant 5).
 */
export async function broadcastCount(topic: string): Promise<number> {
  const { valkey } = await import("../../src/lib/valkey.js");
  const v = await valkey.get(`sse:seq:${topic}`);
  return v ? Number(v) : 0;
}
