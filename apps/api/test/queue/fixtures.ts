import { pool } from "../../src/db/pool.js";
import { createUser } from "../helpers.js";

/** Direct SQL inserts: other modules' routes are out of scope. */

export async function createChallenge(
  overrides: Partial<{
    title: string;
    judgingPanelCriteria: unknown;
    eventKey: string;
    visibility: "visible" | "hidden";
  }> = {},
): Promise<number> {
  const ownerId = await createUser();
  const enterprise = await pool.query(
    `INSERT INTO enterprises (name, event_key) VALUES ($1, COALESCE($2, current_edition()))
     RETURNING id`,
    [`ent-${crypto.randomUUID()}`, overrides.eventKey ?? null],
  );
  await pool.query(`INSERT INTO sponsors (enterprise_id, user_id) VALUES ($1, $2)`, [
    enterprise.rows[0].id,
    ownerId,
  ]);
  const { rows } = await pool.query(
    `INSERT INTO challenges (enterprise_id, title, judging_panel_criteria, visibility)
     VALUES ($1, $2, $3, $4) RETURNING id`,
    [
      enterprise.rows[0].id,
      overrides.title ?? `Challenge ${crypto.randomUUID().slice(0, 8)}`,
      overrides.judgingPanelCriteria ? JSON.stringify(overrides.judgingPanelCriteria) : null,
      overrides.visibility ?? "visible",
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
  await pool.query(`INSERT INTO sponsors (enterprise_id, user_id) VALUES ($1, $2)`, [
    enterpriseId,
    repId,
  ]);
  const challengeIds: number[] = [];
  for (let i = 0; i < count; i++) {
    const { rows } = await pool.query(
      `INSERT INTO challenges (enterprise_id, title, judging_panel_criteria, visibility)
       VALUES ($1, $2, $3, 'visible') RETURNING id`,
      [
        enterpriseId,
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
  await pool.query(`UPDATE rooms SET max_in_waiting_area = $2 WHERE id = $1`, [roomId, capacity]);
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
  await pool.query(`UPDATE rooms SET is_paused = $2 WHERE id = $1`, [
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
 * `rooms_queue_group_fkey` requires the room to be of the queue's enterprise.
 */
export async function assignChallengeToRoom(roomId: number, challengeId: number): Promise<void> {
  await pool.query(
    `UPDATE rooms SET enterprise_id = qg.enterprise_id, enterprise_assigned_at = now(),
            queue_group_id = COALESCE(rooms.queue_group_id, qg.id), queue_assigned_at = now()
       FROM queue_group_challenges qgc
       JOIN queue_groups qg ON qg.id = qgc.queue_group_id
      WHERE qgc.challenge_id = $2 AND rooms.id = $1`,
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
      `UPDATE rooms SET enterprise_id = qg.enterprise_id, enterprise_assigned_at = now(),
              queue_group_id = NULL
         FROM queue_groups qg
        WHERE qg.id = $2 AND rooms.id = $1 AND rooms.enterprise_id IS DISTINCT FROM qg.enterprise_id`,
      [roomId, queueGroupId],
    );
  }
  await pool.query(
    `UPDATE rooms SET queue_group_id = $2, queue_assigned_at = now() WHERE id = $1`,
    [roomId, queueGroupId],
  );
  await applyOwnWaitingCapacity(roomId);
}

export async function poolRoomToEnterprise(roomId: number, enterpriseId: number): Promise<void> {
  await pool.query(
    `UPDATE rooms SET enterprise_id = $2, enterprise_assigned_at = now() WHERE id = $1`,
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
    `INSERT INTO sponsors (enterprise_id, user_id)
     SELECT c.enterprise_id, $2 FROM challenges c
      WHERE c.id = $1 AND NOT EXISTS (
        SELECT 1 FROM sponsors s WHERE s.enterprise_id = c.enterprise_id AND s.user_id = $2
      )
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
 * (docs/product/rules.md invariant 5).
 */
export async function broadcastCount(topic: string): Promise<number> {
  const { valkey } = await import("../../src/lib/valkey.js");
  const v = await valkey.get(`sse:seq:${topic}`);
  return v ? Number(v) : 0;
}
