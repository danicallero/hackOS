import type { JudgingWish } from "@hackos/shared/judging-wish";
import type { DrawInput } from "@hackos/shared/queue-draw";
import type { Queryable } from "../../db/pool.js";
import { ConflictError } from "../../runtime/errors.js";
import { canReturnToQueue, type GenerationPair, pairKey } from "./enqueue.js";
import { REPO_MEMBER_RELATION_SQL } from "./membership.js";
import { readTeamHours } from "./wish-hours.js";

/** Every queue of the edition when empty. The others still count: their teams are busy there. */
export interface DrawScope {
  queueGroupId?: number;
  /** Only the teams of this challenge of the queue. */
  challengeId?: number;
}

export interface DrawGroup {
  id: number;
  challengeIds: number[];
  /** What the submitted projects entered, queued or not. */
  pairs: GenerationPair[];
  /** Pairs with no entry yet, or taken out by clearing the queue. */
  newPairKeys: Set<string>;
  waitingEntryIds: number[];
}

export interface DrawState {
  input: DrawInput;
  targets: DrawGroup[];
  /** Equal while nothing the draw depends on has changed. */
  fingerprint: string;
  fixtureMarker: boolean;
  now: Date;
  /** What minute 0 of the draw is. */
  startsAt: Date;
  /** The start of the judging as it is set, also once it has passed. */
  opensAt: Date | null;
  /** False when the event has no judging hours, so the minutes are not real times. */
  scheduled: boolean;
  endsAt: Date | null;
  judgingStarted: boolean;
  lastDrawId: number | null;
  auditId: string;
}

type EntryRow = {
  id: number;
  repo_id: number;
  challenge_id: number;
  queue_group_id: number;
  status: string;
  last_action: string | null;
  was_called: boolean;
};

type GroupRow = {
  id: number;
  challenge_ids: number[];
  rooms: number;
  cycle_minutes: number;
  preparation_minutes: number;
};

const INSIDE = ["in_room", "presenting"];

export const newPairsOf = (group: DrawGroup) =>
  group.pairs.filter((pair) => group.newPairKeys.has(pairKey(pair)));

async function readSettings(client: Queryable, fixtureMarker: boolean) {
  const { rows } = await client.query<{
    handoff_buffer_minutes: number;
    schedule_start_at: Date | null;
    schedule_end_at: Date | null;
    now: Date;
    audit_id: string;
    last_draw_id: number | null;
  }>(
    `SELECT qs.handoff_buffer_minutes, qs.schedule_start_at, qs.schedule_end_at,
            now() AS now,
            scope.audit_id,
            (SELECT max(id)::int FROM audit_log
              WHERE entity_type = 'queue_draw' AND entity_id = scope.audit_id) AS last_draw_id
       FROM queue_settings qs
      CROSS JOIN (SELECT current_edition() || CASE WHEN $1 THEN ':fixture' ELSE '' END AS audit_id) scope
      WHERE qs.id = 1`,
    [fixtureMarker],
  );
  return rows[0]!;
}

/** Configured times, not the observed ones: the order is drawn before anybody has presented. */
async function readGroups(client: Queryable, fixtureMarker: boolean): Promise<GroupRow[]> {
  const { rows: loose } = await client.query<{ id: number }>(
    `SELECT c.id FROM challenges c
      WHERE c.event_key = current_edition() AND c.is_test_account = $1
        AND NOT EXISTS (SELECT 1 FROM queue_group_challenges own WHERE own.challenge_id = c.id)
      LIMIT 1`,
    [fixtureMarker],
  );
  if (loose[0])
    throw new ConflictError("Challenge has no complete queue-group scope", {
      code: "review_fixture_scope",
      resource: "challenge",
      resourceId: loose[0].id,
    });
  const { rows } = await client.query<GroupRow>(
    `SELECT own.id, own.challenge_ids,
            GREATEST(1, (SELECT count(*) FROM room_queue_groups rqg
                          WHERE rqg.queue_group_id = own.id))::int AS rooms,
            (timing.target_minutes + timing.preparation_minutes)::double precision AS cycle_minutes,
            timing.preparation_minutes::double precision AS preparation_minutes
       FROM (SELECT qg.id, array_agg(c.id ORDER BY c.id) AS challenge_ids
               FROM queue_groups qg
               JOIN queue_group_challenges qgc ON qgc.queue_group_id = qg.id
               JOIN challenges c ON c.id = qgc.challenge_id AND c.is_test_account = $1
              WHERE qg.event_key = current_edition()
              GROUP BY qg.id) own
      CROSS JOIN LATERAL queue_group_timing(own.id) timing
      ORDER BY own.id`,
    [fixtureMarker],
  );
  return rows;
}

async function readPairs(client: Queryable, fixtureMarker: boolean): Promise<GenerationPair[]> {
  const { rows } = await client.query<{ repo_id: number; challenge_id: number }>(
    `SELECT pc.repo_id, pc.challenge_id
       FROM project_challenges pc
       JOIN repos r ON r.id = pc.repo_id AND r.event_key = current_edition()
       JOIN challenges c ON c.id = pc.challenge_id AND c.event_key = current_edition()
      WHERE c.is_test_account = $1 AND r.is_test_account = $1 AND r.submission_status = 'submitted'
      ORDER BY pc.challenge_id, pc.repo_id`,
    [fixtureMarker],
  );
  return rows.map((row) => ({ repoId: row.repo_id, challengeId: row.challenge_id }));
}

/** In queue order. A call before the queue was cleared belongs to a rehearsal, not to this draw. */
async function readEntries(client: Queryable, groupIds: number[]): Promise<EntryRow[]> {
  const { rows } = await client.query<EntryRow>(
    `SELECT qe.id, qe.repo_id, qe.challenge_id, qgc.queue_group_id, qe.status::text AS status,
            CASE WHEN qe.status = 'cancelled' THEN (
              SELECT h.action FROM queue_history h
               WHERE h.queue_entry_id = qe.id ORDER BY h.id DESC LIMIT 1) END AS last_action,
            EXISTS (
              SELECT 1 FROM queue_history h
               WHERE h.queue_entry_id = qe.id AND h.new_status IN ('called', 'in_room', 'presenting')
                 AND NOT EXISTS (SELECT 1 FROM queue_history cleared
                                  WHERE cleared.queue_entry_id = qe.id AND cleared.id > h.id
                                    AND cleared.action = 'queue_clear')) AS was_called
       FROM queue_entries qe
       JOIN queue_group_challenges qgc ON qgc.challenge_id = qe.challenge_id
      WHERE qgc.queue_group_id = ANY($1::int[])
      ORDER BY qgc.queue_group_id, qe.status <> ALL('{in_room,presenting}'::queue_status[]),
               qe.status <> 'called', CASE WHEN qe.status = 'called' THEN qe.called_at END,
               qe.position NULLS LAST, qe.id`,
    [groupIds],
  );
  return rows;
}

/** The wish of each team and the teams that share a person. */
export async function readWishes(client: Queryable, repoIds: number[]) {
  const wishes = await client.query<{ id: number; wish: JudgingWish }>(
    `SELECT id, presentation_timing_preference AS wish FROM repos
      WHERE id = ANY($1::int[]) ORDER BY id`,
    [repoIds],
  );
  const people = await client.query<{ repo_ids: number[] }>(
    `SELECT DISTINCT array_agg(member.repo_id ORDER BY member.repo_id) AS repo_ids
       FROM (${REPO_MEMBER_RELATION_SQL}) member
      WHERE member.repo_id = ANY($1::int[])
      GROUP BY member.user_id
     HAVING count(*) > 1
      ORDER BY repo_ids`,
    [repoIds],
  );
  return { teams: wishes.rows, sharedPeople: people.rows.map((row) => row.repo_ids) };
}

async function readTeams(client: Queryable, repoIds: number[]) {
  const { teams, sharedPeople } = await readWishes(client, repoIds);
  const hours = await readTeamHours(client, repoIds);
  return {
    teams: teams.map((team) => ({ ...team, firstWithin: hours.get(team.id)?.firstWithin ?? null })),
    sharedPeople,
  };
}

/** Who holds a place in one queue, and who has none and wants one. H46: a team has one turn. */
function splitTeams(group: DrawGroup, entries: readonly EntryRow[], redo: boolean) {
  const used = new Set(
    entries.filter((entry) => entry.status === "completed").map((entry) => entry.repo_id),
  );
  const active = entries.filter(
    (entry) => [...INSIDE, "called", "waiting"].includes(entry.status) && !used.has(entry.repo_id),
  );
  const placed = new Set(redo ? [] : active.map((entry) => entry.repo_id));
  const toPlace = new Set([
    ...(redo ? active.map((entry) => entry.repo_id) : []),
    ...newPairsOf(group).map((pair) => pair.repoId),
  ]);
  return {
    placed: [...placed],
    toPlace: [...toPlace].filter((id) => !placed.has(id) && !used.has(id)).sort((a, b) => a - b),
  };
}

function groupOf(
  row: GroupRow,
  entries: readonly EntryRow[],
  pairs: readonly GenerationPair[],
  scope: DrawScope,
): DrawGroup {
  const inScope = scope.queueGroupId === undefined || scope.queueGroupId === row.id;
  const own = inScope
    ? pairs.filter(
        ({ challengeId }) =>
          row.challenge_ids.includes(challengeId) &&
          (scope.challengeId === undefined || scope.challengeId === challengeId),
      )
    : [];
  const entryOf = new Map(
    entries.map((entry) => [
      pairKey({ challengeId: entry.challenge_id, repoId: entry.repo_id }),
      entry,
    ]),
  );
  return {
    id: row.id,
    challengeIds: row.challenge_ids,
    pairs: own,
    newPairKeys: new Set(
      own.map(pairKey).filter((key) => {
        const entry = entryOf.get(key);
        return !entry || canReturnToQueue(entry.status, entry.last_action ?? undefined);
      }),
    ),
    waitingEntryIds: entries.filter((entry) => entry.status === "waiting").map((entry) => entry.id),
  };
}

/** `now` repeats the moment of an earlier read, so that only real changes tell two reads apart. */
export async function loadDrawState(
  client: Queryable,
  fixtureMarker: boolean,
  scope: DrawScope,
  { redo = false, now }: { redo?: boolean; now?: Date } = {},
): Promise<DrawState> {
  const settings = await readSettings(client, fixtureMarker);
  const rows = await readGroups(client, fixtureMarker);
  const pairs = await readPairs(client, fixtureMarker);
  const entries = await readEntries(
    client,
    rows.map((row) => row.id),
  );
  const groups = rows.map((row) => {
    const own = entries.filter((entry) => entry.queue_group_id === row.id);
    const group = groupOf(row, own, pairs, scope);
    return { row, group, ...splitTeams(group, own, redo) };
  });
  const { teams, sharedPeople } = await readTeams(client, [
    ...new Set(groups.flatMap(({ placed, toPlace }) => [...placed, ...toPlace])),
  ]);
  const { schedule_start_at: opens } = settings;
  const readAt = now ?? settings.now;
  const startsAt = opens && opens > readAt ? opens : readAt;
  const facts = {
    handoffMinutes: settings.handoff_buffer_minutes,
    teams,
    sharedPeople,
    queues: groups.map(({ row, placed, toPlace }) => ({
      id: row.id,
      rooms: row.rooms,
      cycleMinutes: row.cycle_minutes,
      preparationMinutes: row.preparation_minutes,
      placed,
      toPlace,
    })),
  };
  const targets = groups
    .map(({ group }) => group)
    .filter((group) => scope.queueGroupId === undefined || scope.queueGroupId === group.id);
  return {
    input: facts,
    targets,
    // Without the hours: they move with the clock once somebody is presenting.
    fingerprint: JSON.stringify([
      { ...facts, teams: teams.map(({ id, wish }) => [id, wish]) },
      targets.map((group) => [group.id, group.challengeIds, [...group.newPairKeys]]),
      entries.map((entry) => [entry.id, entry.status]),
    ]),
    fixtureMarker,
    now: readAt,
    startsAt,
    opensAt: opens,
    scheduled: opens !== null,
    endsAt: settings.schedule_end_at,
    judgingStarted: entries.some(
      (entry) => entry.was_called || [...INSIDE, "called", "completed"].includes(entry.status),
    ),
    lastDrawId: settings.last_draw_id,
    auditId: settings.audit_id,
  };
}
