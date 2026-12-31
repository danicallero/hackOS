import "./env.js";
import { CAPABILITIES } from "@hackos/shared/capabilities";
import { ERROR_REASONS } from "@hackos/shared/error-reasons";
import type { JudgingPlannerData, PlanChanges } from "@hackos/shared/judging-plan";
import { beforeEach, describe, expect, it } from "vitest";
import type { App } from "../../src/app.js";
import { createApplication, createResponse } from "../applications/fixtures.js";
import {
  asUser,
  createUser,
  createUserWithCapabilities,
  makeCurrentEdition,
  useTestApp,
} from "../helpers.js";
import { setHackingWindow } from "../projects/fixtures.js";
import {
  assignChallengeToRoom,
  createChallenge,
  createEnterpriseChallenges,
  createRepoWithTeam,
  createRoom,
  mergeChallengesIntoOneGroup,
  queueGroupOf,
} from "./fixtures.js";

/** H29, H32, H39, H46: what the planner reads and what applying a plan writes. */

const getApp = useTestApp();
let app: App;
let adminId: number;

beforeEach(async () => {
  app = await getApp();
  adminId = await createUserWithCapabilities([CAPABILITIES.QUEUE_ADMIN]);
});

const query = async (sql: string, params: unknown[] = []) =>
  (await (await import("../../src/db/pool.js")).pool.query(sql, params)).rows;

const get = (url: string, userId = adminId) =>
  app.inject({ method: "GET", url, headers: asUser(userId) });
const planner = async (): Promise<JudgingPlannerData> => (await get("/api/queue/planner")).json();
const post = (url: string, payload: object, userId = adminId) =>
  app.inject({ method: "POST", url, headers: asUser(userId), payload });

const NOTHING: PlanChanges = { rooms: [], newRooms: [], doorPlaces: [], times: [] };
const apply = (changes: Partial<PlanChanges>, userId = adminId) =>
  post("/api/queue/planner/apply", { ...NOTHING, ...changes }, userId);

async function team(challengeIds: number[], status = "submitted") {
  const { repoId } = await createRepoWithTeam();
  await query(`UPDATE repos SET submission_status = $2 WHERE id = $1`, [repoId, status]);
  await query(
    `INSERT INTO project_challenges (repo_id, challenge_id) SELECT $1, unnest($2::int[])`,
    [repoId, challengeIds],
  );
  return repoId;
}

const queueOfRoom = async (roomId: number) =>
  (await query(`SELECT queue_group_id AS id FROM rooms WHERE id = $1`, [roomId]))[0]?.id ?? null;

const everything = () =>
  query(`SELECT (SELECT count(*) FROM audit_log)::int AS audits,
                (SELECT count(*) FROM rooms)::int AS rooms,
                (SELECT count(*) FROM queue_groups)::int AS queues,
                (SELECT count(*) FROM challenges)::int AS challenges`);

describe("reading the planner", () => {
  it("is only for queue admins, and writes nothing", async () => {
    const outsider = await createUser();
    const operator = await createUserWithCapabilities([CAPABILITIES.QUEUE_OPERATE]);
    for (const userId of [outsider, operator]) {
      expect((await get("/api/queue/planner", userId)).statusCode).toBe(403);
      expect((await apply({}, userId)).statusCode).toBe(403);
    }
    const before = await everything();
    expect((await get("/api/queue/planner")).statusCode).toBe(200);
    expect(await everything()).toEqual(before);
  });

  it("counts drafts while they can be submitted, and every project in a mandatory challenge", async () => {
    const [everyone, prize] = [await createChallenge(), await createChallenge()];
    await query(`UPDATE challenges SET mandatory = true WHERE id = $1`, [everyone]);
    await setHackingWindow(true);
    const submitted = await team([everyone, prize]);
    const draft = await team([prize], "draft");
    const neither = await team([]);

    const open = await planner();
    const queueId = await queueGroupOf(everyone);
    const teamsOf = (data: JudgingPlannerData, id: number) =>
      data.queues.find((queue) => queue.id === id)?.toPlace;
    expect(open).toMatchObject({ projects: 3, started: false });
    expect(open.queues[0]).toMatchObject({ id: queueId, mandatory: true, observed: null });
    expect(teamsOf(open, queueId)).toEqual([submitted, draft, neither]);
    expect(teamsOf(open, await queueGroupOf(prize))).toEqual([submitted, draft]);

    await query(
      `UPDATE editions SET hacking_ends_at = now() - interval '1 minute' WHERE is_current`,
    );
    const closed = await planner();
    expect(closed).toMatchObject({ projects: 2 });
    expect(teamsOf(closed, await queueGroupOf(prize))).toEqual([submitted]);
  });

  it("expects the places of the participant forms, or who was accepted without a limit", async () => {
    const applicationId = await createApplication();
    for (const status of ["accepted", "confirmed", "review", "declined"])
      await createResponse(await createUser(), applicationId, { status });
    expect((await planner()).people).toBe(2);
    await createApplication({ capacity: 90 });
    expect((await planner()).people).toBe(92);
    await createApplication({ type: "mentor", capacity: 30 });
    expect((await planner()).people).toBe(92);
    await query(`DELETE FROM application_grants_roles`);
    expect((await planner()).people).toBe(122);
    await query(`UPDATE applications SET attendance_kind = 'mentor'`);
    expect((await planner()).people).toBeNull();
  });

  it("leaves out the teams judged and says who is inside and for how long", async () => {
    const challengeId = await createChallenge();
    const room = await createRoom();
    await assignChallengeToRoom(room, challengeId);
    const spare = await createRoom();
    const [judged, inside, waiting] = [
      await team([challengeId]),
      await team([challengeId]),
      await team([challengeId]),
    ];
    await query(
      `INSERT INTO queue_entries (repo_id, challenge_id, status, position, assigned_room_id, presentation_started_at)
       VALUES ($1, $4, 'completed', NULL, $5, NULL), ($2, $4, 'presenting', NULL, $5, now()),
              ($3, $4, 'waiting', 1, NULL, NULL)`,
      [judged, inside, waiting, challengeId, room],
    );
    const data = await planner();
    expect(data.started).toBe(true);
    expect(data.queues[0]).toMatchObject({ placed: [waiting], toPlace: [] });
    const roomOf = (id: number) => data.rooms.find((own) => own.id === id);
    expect(roomOf(room)).toMatchObject({ busy: true, inside: { teamId: inside } });
    expect(roomOf(room)?.inside?.minutesLeft).toBeGreaterThan(0);
    expect(roomOf(spare)).toMatchObject({ queueId: null, busy: false, inside: null });
  });

  it("says how the projects of the last edition were spread, in totals only", async () => {
    // Everybody in the mandatory one, six in the first and the last ones and one more in the second.
    const judge = async (projects: number) => {
      const [mandatory, first, second] = [
        await createChallenge(),
        await createChallenge(),
        await createChallenge(),
      ];
      await query(`UPDATE challenges SET mandatory = true WHERE id = $1`, [mandatory]);
      for (let index = 0; index < projects; index += 1)
        await team([
          mandatory,
          ...(index < 6 ? [first] : []),
          ...(index > 7 || index === 0 ? [second] : []),
        ]);
    };
    // Fewer than ten say little.
    await judge(9);
    await makeCurrentEdition("planner-next");
    adminId = await createUserWithCapabilities([CAPABILITIES.QUEUE_ADMIN]);
    expect(await planner()).toMatchObject({ past: null, people: null, submissionsOpen: true });

    await judge(10);
    await makeCurrentEdition("planner-last");
    adminId = await createUserWithCapabilities([CAPABILITIES.QUEUE_ADMIN]);
    const { past } = await planner();
    expect(past).toEqual({
      edition: expect.any(String),
      peoplePerTeam: expect.any(Number),
      byChallenges: expect.any(Array),
      popularity: [6, 3],
      sharedProjects: 0,
    });
    // One in both, five and two in one, two in none.
    expect(new Map(past?.byChallenges)).toEqual(
      new Map([
        [2, 1],
        [1, 7],
        [0, 2],
      ]),
    );
  });
});

describe("applying a plan", () => {
  async function twoQueues() {
    const [a, b] = [await createChallenge(), await createChallenge()];
    const [served, spare] = [await createRoom(), await createRoom()];
    await assignChallengeToRoom(served, a);
    return { a, b, served, spare, queueA: await queueGroupOf(a), queueB: await queueGroupOf(b) };
  }

  it("moves rooms to queues of any company, creates the rooms chosen and saves places and times", async () => {
    const { b, served, spare, queueA, queueB } = await twoQueues();
    const data = await planner();
    const now = data.queues.find((queue) => queue.id === queueB)!;
    const response = await apply({
      rooms: [
        { roomId: served, from: queueA, to: queueB },
        { roomId: spare, from: null, to: queueA },
      ],
      newRooms: [{ name: "Aula nueva", queueId: queueB }],
      doorPlaces: [{ queueId: queueB, from: now.doorPlaces, to: 3 }],
      times: [
        {
          queueId: queueB,
          from: {
            presentationSeconds: now.presentationMinutes * 60,
            preparationSeconds: now.preparationMinutes * 60,
          },
          to: { presentationSeconds: 300, preparationSeconds: 60 },
        },
      ],
    });
    expect(response.statusCode).toBe(200);
    const [created] = response.json().createdRooms;
    expect(created.name).toBe("Aula nueva");

    const after = await planner();
    const roomsOf = (id: number) =>
      after.rooms.flatMap((room) => (room.queueId === id ? room.id : [])).sort((x, y) => x - y);
    expect(roomsOf(queueA)).toEqual([spare]);
    expect(roomsOf(queueB)).toEqual([served, created.id].sort((x, y) => x - y));
    expect(after.queues.find((queue) => queue.id === queueB)).toMatchObject({
      doorPlaces: 3,
      presentationMinutes: 5,
      preparationMinutes: 1,
    });
    const audits = await query(
      `SELECT entity_type, entity_id::int AS id, action FROM audit_log WHERE actor_id = $1`,
      [adminId],
    );
    expect(audits).toEqual(
      expect.arrayContaining([
        { entity_type: "room", id: served, action: "assign_enterprise" },
        { entity_type: "room", id: created.id, action: "create" },
        { entity_type: "queue_group", id: queueB, action: "queue_group.update" },
        { entity_type: "challenge", id: b, action: "judging_timing" },
      ]),
    );
  });

  it("gives a shared queue's time to each of its challenges", async () => {
    const { challengeIds } = await createEnterpriseChallenges(2);
    const queueId = await mergeChallengesIntoOneGroup(challengeIds);
    const now = (await planner()).queues.find((queue) => queue.id === queueId)!;
    const response = await apply({
      times: [
        {
          queueId,
          from: {
            presentationSeconds: now.presentationMinutes * 60,
            preparationSeconds: now.preparationMinutes * 60,
          },
          to: { presentationSeconds: 420, preparationSeconds: 90 },
        },
      ],
    });
    expect(response.statusCode).toBe(200);
    expect(
      await query(
        `SELECT target_seconds_per_team AS target, preparation_seconds AS preparation
           FROM challenges WHERE id = ANY($1::int[])`,
        [challengeIds],
      ),
    ).toEqual([
      { target: 420, preparation: 90 },
      { target: 420, preparation: 90 },
    ]);
  });

  it("says what changed since the plan was opened and writes none of it", async () => {
    const { served, spare, queueA, queueB } = await twoQueues();
    const before = await everything();
    const response = await apply({
      rooms: [
        { roomId: spare, from: null, to: queueB },
        { roomId: served, from: null, to: queueB },
      ],
      newRooms: [{ name: "Aula nueva", queueId: queueB }],
      doorPlaces: [{ queueId: queueA, from: 9, to: 1 }],
    });
    expect(response.statusCode).toBe(409);
    expect(response.json().error.details).toEqual({
      code: ERROR_REASONS.JUDGING_PLAN_CHANGED,
      roomIds: [served],
      queueIds: [queueA],
    });
    expect(await everything()).toEqual(before);
    expect(await queueOfRoom(spare)).toBeNull();
  });

  it("does not move a room with a team at its door or inside", async () => {
    const { a, served, spare, queueA, queueB } = await twoQueues();
    const repoId = await team([a]);
    await query(
      `INSERT INTO queue_entries (repo_id, challenge_id, status, assigned_room_id, called_at)
       VALUES ($1, $2, 'called', $3, now())`,
      [repoId, a, served],
    );
    const response = await apply({
      rooms: [
        { roomId: spare, from: null, to: queueB },
        { roomId: served, from: queueA, to: queueB },
      ],
    });
    expect(response.statusCode).toBe(409);
    expect(response.json().error.details).toEqual({
      code: ERROR_REASONS.JUDGING_PLAN_ROOM_BUSY,
      roomIds: [served],
    });
    expect(await queueOfRoom(spare)).toBeNull();
    expect(await queueOfRoom(served)).toBe(queueA);
  });

  it("undoes everything when a later step fails", async () => {
    const { spare, queueA, queueB } = await twoQueues();
    const before = await everything();
    await query(`CREATE FUNCTION refuse_planner_test() RETURNS trigger LANGUAGE plpgsql AS
      $$ BEGIN RAISE EXCEPTION 'refused'; END $$`);
    await query(`CREATE TRIGGER refuse_planner_test BEFORE UPDATE OF max_in_waiting_area
      ON queue_groups FOR EACH ROW EXECUTE FUNCTION refuse_planner_test()`);
    try {
      const response = await apply({
        rooms: [{ roomId: spare, from: null, to: queueB }],
        newRooms: [{ name: "Aula nueva", queueId: queueA }],
        doorPlaces: [{ queueId: queueA, from: 2, to: 1 }],
      });
      expect(response.statusCode).toBe(500);
    } finally {
      await query(`DROP TRIGGER refuse_planner_test ON queue_groups`);
      await query(`DROP FUNCTION refuse_planner_test()`);
    }
    expect(await everything()).toEqual(before);
    expect(await queueOfRoom(spare)).toBeNull();
  });

  it("refuses rooms and queues that do not exist, and the same room twice", async () => {
    const { spare, queueA, queueB } = await twoQueues();
    const before = await everything();
    // Trial things have negative ids in the browser.
    expect((await apply({ rooms: [{ roomId: -1, from: null, to: queueB }] })).statusCode).toBe(400);
    expect((await apply({ rooms: [{ roomId: spare, from: null, to: 999_999 }] })).statusCode).toBe(
      409,
    );
    const twice = [queueA, queueB].map((to) => ({ roomId: spare, from: null, to }));
    expect((await apply({ rooms: twice })).statusCode).toBe(400);
    expect(await everything()).toEqual(before);
  });
});
