import type {
  JudgingPlannerData,
  PastEditionShape,
  PlannerQueue,
  PlannerRoom,
} from "@hackos/shared/judging-plan";
import type { JudgingWish } from "@hackos/shared/judging-wish";
import { teamMinutesLeft } from "@hackos/shared/queue-estimate";
import { type Queryable, withTransaction } from "../../db/pool.js";
import { isSyntheticOperator } from "../../lib/fixture-subject-scope.js";
import { NotFoundError } from "../../runtime/errors.js";
import { type DrawState, loadDrawState, readWishes } from "./draw-state.js";
import { type QueueEstimate, readQueueEstimates } from "./estimates.js";
import { REPO_MEMBER_RELATION_SQL } from "./membership.js";
import { DEFAULT_WAITING_CAPACITY, QUEUE_WAITING_CAPACITY_SQL } from "./waiting-capacity.js";
import { readDrafts, SUBMISSIONS_OPEN_SQL } from "./wish-hours.js";

/** H29, H39: what the judging planner starts from. The planning itself happens in the browser. */

interface QueueRow {
  id: number;
  name: string;
  enterprise_id: number;
  enterprise_name: string;
  mandatory: boolean;
  challenges: number;
  door_places: number;
}

const QUEUES_SQL = `
  SELECT qg.id, qg.display_name AS name, qg.enterprise_id, e.name AS enterprise_name,
         bool_or(c.mandatory) AS mandatory, count(*)::int AS challenges,
         ${QUEUE_WAITING_CAPACITY_SQL} AS door_places
    FROM queue_groups qg
    JOIN enterprises e ON e.id = qg.enterprise_id
    JOIN queue_group_challenges qgc ON qgc.queue_group_id = qg.id
    JOIN challenges c ON c.id = qgc.challenge_id
   WHERE c.is_test_account = $1 AND qg.event_key = $2
   GROUP BY qg.id, e.id
   ORDER BY bool_or(c.mandatory) DESC, qg.display_name, qg.id`;

interface ProjectRow {
  id: number;
  draft: boolean;
  eligible: boolean;
}

/** Drafts count while they can still be submitted. */
async function readProjects(client: Queryable, fixtureMarker: boolean): Promise<ProjectRow[]> {
  const { rows } = await client.query<ProjectRow>(
    `SELECT r.id, r.submission_status <> 'submitted' AS draft, COALESCE(pe.eligible, true) AS eligible
       FROM repos r LEFT JOIN project_eligibility pe ON pe.repo_id = r.id
      WHERE r.event_key = current_edition() AND r.is_test_account = $1
        AND (r.submission_status = 'submitted' OR ${SUBMISSIONS_OPEN_SQL})
      ORDER BY r.id`,
    [fixtureMarker],
  );
  return rows;
}

async function readRooms(client: Queryable, fixtureMarker: boolean) {
  const { rows } = await client.query<
    Omit<PlannerRoom, "inside" | "stopped"> & { paused: boolean }
  >(
    `SELECT r.id, r.name, r.name_i18n, re.enterprise_id AS "enterpriseId", rqg.queue_group_id AS "queueId",
            rqg.max_in_waiting_area AS "doorPlaces", COALESCE(rqs.is_paused, true) AS paused,
            EXISTS (SELECT 1 FROM queue_entries qe WHERE qe.assigned_room_id = r.id
                       AND qe.status IN ('called', 'in_room', 'presenting')) AS busy
       FROM rooms r
       LEFT JOIN room_enterprises re ON re.room_id = r.id
       LEFT JOIN room_queue_groups rqg ON rqg.room_id = r.id
       LEFT JOIN room_queue_state rqs ON rqs.room_id = r.id
      WHERE r.event_key = current_edition()
        AND NOT EXISTS (
              SELECT 1 FROM queue_group_challenges qgc JOIN challenges c ON c.id = qgc.challenge_id
               WHERE qgc.queue_group_id = rqg.queue_group_id AND c.is_test_account <> $1)
      ORDER BY r.name, r.id`,
    [fixtureMarker],
  );
  return rows;
}

/** Null before anybody has a team. */
async function readPeoplePerTeam(client: Queryable, repoIds: number[]): Promise<number | null> {
  const { rows } = await client.query<{ average: number | null }>(
    `SELECT avg(people)::float8 AS average FROM (
       SELECT count(DISTINCT member.user_id) AS people FROM (${REPO_MEMBER_RELATION_SQL}) member
        WHERE member.repo_id = ANY($1::int[]) GROUP BY member.repo_id) team`,
    [repoIds],
  );
  return rows[0]?.average ?? null;
}

/** Takes part: a place offered or accepted. Null before the first one. */
async function readPeople(client: Queryable, eventKey: string): Promise<number | null> {
  const { rows } = await client.query<{ people: number }>(
    `SELECT count(DISTINCT ar.user_id)::int AS people
       FROM application_responses ar JOIN applications a ON a.id = ar.application_id
      WHERE a.event_key = $1 AND a.attendance_kind = 'participant'
        AND ar.status IN ('accepted', 'confirmed')`,
    [eventKey],
  );
  return rows[0]?.people || null;
}

async function readPastEditions(client: Queryable) {
  const { rows } = await client.query<JudgingPlannerData["pastEditions"][number]>(
    `SELECT e.event_key AS "eventKey", e.name,
            extract(year FROM COALESCE(e.starts_at, e.created_at) AT TIME ZONE e.timezone)::int AS year
       FROM editions e
      WHERE e.event_key <> current_edition() AND e.status <> 'draft'
        AND EXISTS (SELECT 1 FROM repos r JOIN project_challenges pc ON pc.repo_id = r.id
                     WHERE r.event_key = e.event_key AND r.submission_status = 'submitted'
                       AND NOT r.is_test_account)
      ORDER BY e.starts_at DESC NULLS LAST, e.event_key`,
  );
  return rows;
}

function plannerQueue(
  row: QueueRow,
  { queue, timing }: QueueEstimate,
  placed: number[],
  toPlace: number[],
): PlannerQueue {
  return {
    id: row.id,
    name: row.name,
    enterpriseId: row.enterprise_id,
    enterpriseName: row.enterprise_name,
    mandatory: row.mandatory,
    challenges: row.challenges,
    presentationMinutes: timing.targetMinutes,
    preparationMinutes: timing.configuredPreparationMinutes,
    observed:
      timing.sampleCount > 0
        ? {
            presentationMinutes: queue.presentationMinutes,
            preparationMinutes: queue.preparationMinutes,
          }
        : null,
    doorPlaces: row.door_places,
    placed,
    toPlace,
  };
}

/** The team inside each room and what it has left, by room. */
function teamsInside(estimates: Iterable<QueueEstimate>) {
  const inside = new Map<number, { teamId: number; minutesLeft: number }>();
  for (const { queue, inside: places } of estimates)
    places.forEach(({ roomId, teamId }, index) => {
      const room = queue.rooms[index];
      if (room && teamId !== null)
        inside.set(roomId, { teamId, minutesLeft: teamMinutesLeft(queue, room) });
    });
  return inside;
}

/** Teams with an entry, whatever became of it: the draw already says who still has to present. */
async function readEntered(client: Queryable, queueIds: number[]) {
  const { rows } = await client.query<{ id: number; teams: number[] }>(
    `SELECT qgc.queue_group_id AS id, array_agg(DISTINCT qe.repo_id) AS teams
       FROM queue_group_challenges qgc
       JOIN queue_entries qe ON qe.challenge_id = qgc.challenge_id
      WHERE qgc.queue_group_id = ANY($1::int[]) GROUP BY qgc.queue_group_id`,
    [queueIds],
  );
  return new Map(rows.map((row) => [row.id, new Set(row.teams)]));
}

async function plannerQueues(
  client: Queryable,
  state: DrawState,
  projects: ProjectRow[],
  eventKey: string,
) {
  const { rows } = await client.query<QueueRow>(QUEUES_SQL, [state.fixtureMarker, eventKey]);
  const ids = rows.map((row) => row.id);
  const estimates = await readQueueEstimates(client, ids);
  const drafts = await readDrafts(client, ids);
  const entered = await readEntered(client, ids);
  const inside = teamsInside(estimates.values());
  const drawn = new Map(state.input.queues.map((queue) => [queue.id, queue]));
  const eligible = new Set(projects.flatMap((project) => (project.eligible ? project.id : [])));
  const queues = rows.map((row) => {
    const { placed = [], toPlace = [] } = drawn.get(row.id) ?? {};
    const insideHere = new Set(
      (estimates.get(row.id)?.inside ?? []).flatMap(({ teamId }) => teamId ?? []),
    );
    // Projects from before the challenge was mandatory do not have it, and present all the same.
    const everyone = row.mandatory
      ? projects.flatMap(({ id }) => (entered.get(row.id)?.has(id) ? [] : id))
      : [];
    const entering = new Set([...toPlace, ...(drafts.get(row.id) ?? []), ...everyone]);
    for (const id of placed) entering.delete(id);
    return plannerQueue(
      row,
      estimates.get(row.id) as QueueEstimate,
      placed.filter((id) => eligible.has(id) && !insideHere.has(id)),
      [...entering].sort((a, b) => a - b),
    );
  });
  return { queues, inside };
}

export async function readJudgingPlanner(actorId: number): Promise<JudgingPlannerData> {
  return withTransaction(
    async (client) => {
      const state = await loadDrawState(client, await isSyntheticOperator(client, actorId), {});
      const { rows: edition } = await client.query<{ key: string }>(
        `SELECT current_edition() AS key`,
      );
      const eventKey = edition[0]!.key;
      const { rows: open } = await client.query<{ open: boolean }>(
        `SELECT ${SUBMISSIONS_OPEN_SQL} AS open FROM (SELECT current_edition() AS event_key) r`,
      );
      const projects = await readProjects(client, state.fixtureMarker);
      const { queues, inside } = await plannerQueues(client, state, projects, eventKey);
      const rooms = await readRooms(client, state.fixtureMarker);
      const { teams, sharedPeople } = await readWishes(client, [
        ...new Set([
          ...projects.map((project) => project.id),
          ...queues.flatMap((queue) => [...queue.placed, ...queue.toPlace]),
        ]),
      ]);
      const defaults = (await readQueueEstimates(client, [null])).get(null)!.timing;
      return {
        eventKey,
        pastEditions: await readPastEditions(client),
        startsAt: state.opensAt?.toISOString() ?? null,
        endsAt: state.endsAt?.toISOString() ?? null,
        now: state.now.toISOString(),
        started: state.judgingStarted,
        handoffMinutes: state.input.handoffMinutes,
        projects: projects.length,
        drafts: projects.filter((project) => project.draft).length,
        submissionsOpen: open[0]!.open,
        people: await readPeople(client, eventKey),
        peoplePerTeam: await readPeoplePerTeam(
          client,
          projects.map((project) => project.id),
        ),
        defaults: {
          presentationMinutes: defaults.targetMinutes,
          preparationMinutes: defaults.configuredPreparationMinutes,
          doorPlaces: DEFAULT_WAITING_CAPACITY,
        },
        queues,
        rooms: rooms.map(({ paused, ...room }) => ({
          ...room,
          stopped: paused && state.judgingStarted,
          inside: inside.get(room.id) ?? null,
        })),
        teams,
        sharedPeople,
      };
    },
    { snapshotRead: true },
  );
}

/** Numbers instead of the ids of an earlier event's projects: only the shape matters here. */
function anonymous(repoIds: number[]) {
  const numbers = new Map(repoIds.map((id, index) => [id, index + 1]));
  return (ids: number[]) => ids.map((id) => numbers.get(id)!);
}

export async function readPastEditionShape(eventKey: string): Promise<PastEditionShape> {
  return withTransaction(
    async (client) => {
      const past = (await readPastEditions(client)).some((own) => own.eventKey === eventKey);
      if (!past) throw new NotFoundError("Edition not found", { eventKey });
      const { rows: queues } = await client.query<QueueRow>(QUEUES_SQL, [false, eventKey]);
      const ids = queues.map((queue) => queue.id);
      const { rows: entered } = await client.query<{ id: number; teams: number[] }>(
        `SELECT qgc.queue_group_id AS id, array_agg(DISTINCT r.id ORDER BY r.id) AS teams
           FROM queue_group_challenges qgc
           JOIN project_challenges pc ON pc.challenge_id = qgc.challenge_id
           JOIN repos r ON r.id = pc.repo_id
          WHERE qgc.queue_group_id = ANY($1::int[]) AND r.submission_status = 'submitted'
            AND NOT r.is_test_account
          GROUP BY qgc.queue_group_id`,
        [ids],
      );
      const { rows: rooms } = await client.query<{ id: number; rooms: number }>(
        `SELECT queue_group_id AS id, count(*)::int AS rooms FROM room_queue_groups
          WHERE queue_group_id = ANY($1::int[]) GROUP BY queue_group_id`,
        [ids],
      );
      const repoIds = [...new Set(entered.flatMap((row) => row.teams))].sort((a, b) => a - b);
      const numbered = anonymous(repoIds);
      const teamsOf = new Map(entered.map((row) => [row.id, numbered(row.teams)]));
      const estimates = await readQueueEstimates(client, ids);
      const { teams, sharedPeople } = await readWishes(client, repoIds);
      return {
        projects: repoIds.length,
        queues: queues.map((row) => ({
          ...plannerQueue(
            row,
            estimates.get(row.id) as QueueEstimate,
            [],
            row.mandatory ? numbered(repoIds) : (teamsOf.get(row.id) ?? []),
          ),
          observed: null,
        })),
        teams: teams.map(({ id, wish }): { id: number; wish: JudgingWish } => ({
          id: numbered([id])[0]!,
          wish,
        })),
        sharedPeople: sharedPeople.map(numbered),
        people: await readPeople(client, eventKey),
        peoplePerTeam: await readPeoplePerTeam(client, repoIds),
        rooms: Object.fromEntries(rooms.map((row) => [row.id, row.rooms])),
      };
    },
    { snapshotRead: true },
  );
}
