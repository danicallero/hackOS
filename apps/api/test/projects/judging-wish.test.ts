import "./env.js";
import { CAPABILITIES } from "@hackos/shared/capabilities";
import { ERROR_REASONS } from "@hackos/shared/error-reasons";
import { beforeEach, describe, expect, it } from "vitest";
import type { App } from "../../src/app.js";
import { pool } from "../../src/db/pool.js";
import { asUser, createUser, createUserWithCapabilities, useTestApp } from "../helpers.js";
import {
  assignChallengeToRoom,
  createEnterpriseChallenges,
  createRoom,
  mergeChallengesIntoOneGroup,
  queueGroupOf,
} from "../queue/fixtures.js";
import { createChallenge, setHackingWindow } from "./fixtures.js";

/** H20: when a team would like to be judged. What the draw does with it is in test/queue. */

const getApp = useTestApp();
let app: App;
let member: number;
let repoId: number;

beforeEach(async () => {
  app = await getApp();
  member = await createUser();
  await setHackingWindow(true);
  const { rows } = await pool.query(
    `INSERT INTO repos (name, submission_status, submitted_at) VALUES ('Mareas', 'submitted', now()) RETURNING id`,
  );
  repoId = rows[0].id;
  await pool.query(`INSERT INTO submissions (repo_id, user_id, status) VALUES ($1, $2, 'active')`, [
    repoId,
    member,
  ]);
  await pool.query(
    `UPDATE queue_settings SET schedule_start_at = '2100-05-10T08:00:00Z', wish_opens_at = NULL,
            schedule_end_at = '2100-05-10T12:30:00Z' WHERE id = 1`,
  );
});

const ask = (payload: object, userId = member) =>
  app.inject({
    method: "PATCH",
    url: `/api/me/projects/${repoId}`,
    headers: asUser(userId),
    payload,
  });
const wishView = async (url = `/api/me/projects/${repoId}`, userId = member) =>
  (await app.inject({ method: "GET", url, headers: asUser(userId) })).json().judgingWish;

async function queued(status: string) {
  const challengeId = await createChallenge("Reto");
  await pool.query(
    `INSERT INTO queue_entries (challenge_id, repo_id, status, position) VALUES ($1, $2, $3, 1)`,
    [challengeId, repoId, status],
  );
}

const enter = (challengeId: number, ids: number[]) =>
  pool.query(
    `INSERT INTO project_challenges (repo_id, challenge_id) SELECT unnest($2::int[]), $1`,
    [challengeId, ids],
  );

/** Our project and others; ten minutes a team unless the challenge says so. */
async function challengeWith(teams: number, status = "submitted", known?: number) {
  const challengeId = known ?? (await createChallenge("Reto"));
  const { rows } = await pool.query(
    `INSERT INTO repos (name, submission_status) SELECT 'Equipo ' || n, $2
       FROM generate_series(1, $1::int) n RETURNING id`,
    [teams - 1, status],
  );
  await enter(challengeId, [repoId, ...rows.map((row) => row.id)]);
  return challengeId;
}

const at = (clock: string) => `2100-05-10T${clock}:00.000Z`;
const hours = (...clocks: [string, string, string, string]) => ({
  early: { from: at(clocks[0]), until: at(clocks[1]) },
  middle: { from: at(clocks[1]), until: at(clocks[2]) },
  late: { from: at(clocks[2]), until: at(clocks[3]) },
});

describe("the hours a team can choose", () => {
  it("come from the teams in its challenge, its rooms and its times", async () => {
    const challengeId = await challengeWith(12);
    expect(await wishView()).toEqual({
      canEdit: true,
      drawn: false,
      opensAt: null,
      several: false,
      times: hours("08:00", "08:40", "09:20", "10:00"),
      allBefore: null,
    });
    await pool.query(
      `UPDATE challenges SET target_seconds_per_team = 1080, preparation_seconds = 120 WHERE id = $1`,
      [challengeId],
    );
    expect((await wishView()).times).toEqual(hours("08:00", "09:20", "10:40", "12:00"));
    for (const _ of [1, 2])
      await assignChallengeToRoom(await createRoom({ isPaused: true }), challengeId);
    expect((await wishView()).times).toEqual(hours("08:00", "08:40", "09:20", "10:00"));
  });

  it("follow the rooms of each queue of a company, added or taken away", async () => {
    const { challengeIds } = await createEnterpriseChallenges(2);
    const [short, long] = challengeIds as [number, number];
    const admin = await createUserWithCapabilities([CAPABILITIES.QUEUE_ADMIN]);
    const setRooms = async (challengeId: number, roomIds: number[]) => {
      const answer = await app.inject({
        method: "PUT",
        url: `/api/queue/groups/${await queueGroupOf(challengeId)}/rooms`,
        headers: asUser(admin),
        payload: { roomIds },
      });
      expect(answer.statusCode).toBe(200);
    };
    await challengeWith(24, "submitted", long);
    const oneRoom = hours("08:00", "09:20", "10:40", "12:00");
    const rooms = [await createRoom(), await createRoom()];
    for (const room of rooms) await assignChallengeToRoom(room, short);
    expect((await wishView()).times).toEqual(oneRoom);
    await setRooms(long, rooms);
    expect((await wishView()).times).toEqual(hours("08:00", "08:40", "09:20", "10:00"));
    // One goes back to the other queue of the company, which our project did not enter.
    await setRooms(short, [rooms[0]!]);
    expect((await wishView()).times).toEqual(oneRoom);
  });

  it("are rounded to five minutes and go past the end when the teams do not fit", async () => {
    await challengeWith(35);
    expect((await wishView()).times).toEqual(hours("08:00", "09:55", "11:55", "13:50"));
  });

  it("are not offered with less than an hour of teams, and come back when more enter", async () => {
    const challengeId = await challengeWith(5);
    expect(await wishView()).toMatchObject({ canEdit: true, times: null, allBefore: at("08:50") });
    const { rows } = await pool.query(
      `INSERT INTO repos (name, submission_status) VALUES ('Sexto', 'submitted') RETURNING id`,
    );
    await enter(challengeId, [rows[0].id]);
    expect((await wishView()).times).toEqual(hours("08:00", "08:20", "08:40", "09:00"));
  });

  it("need a start time and a challenge", async () => {
    expect(await wishView()).toMatchObject({ canEdit: true, times: null, allBefore: null });
    await challengeWith(12);
    await pool.query(
      `UPDATE queue_settings SET schedule_start_at = NULL, schedule_end_at = NULL WHERE id = 1`,
    );
    expect(await wishView()).toMatchObject({ canEdit: true, times: null, allBefore: null });
  });

  it("count the drafts only while they can still be submitted", async () => {
    await challengeWith(12, "draft");
    expect((await wishView()).times).toEqual(hours("08:00", "08:40", "09:20", "10:00"));
    await pool.query(
      `UPDATE editions SET hacking_ends_at = now() - interval '1 minute' WHERE is_current`,
    );
    expect(await wishView()).toMatchObject({ times: null, allBefore: at("08:10") });
  });

  it("are those of the first presentation in several challenges, and keep the wish", async () => {
    const { challengeIds } = await createEnterpriseChallenges(2);
    await challengeWith(40, "submitted", challengeIds[0]);
    expect((await ask({ presentationTimingPreference: "late" })).statusCode).toBe(200);
    await challengeWith(9, "submitted", challengeIds[1]);
    expect(await wishView()).toMatchObject({
      several: true,
      times: hours("08:00", "08:30", "09:00", "09:30"),
    });
    const { rows } = await pool.query(
      `SELECT presentation_timing_preference AS wish FROM repos WHERE id = $1`,
      [repoId],
    );
    expect(rows[0].wish).toBe("late");

    // H46: in one shared queue the team presents once, among all 48.
    await mergeChallengesIntoOneGroup(challengeIds);
    expect(await wishView()).toMatchObject({
      several: false,
      times: hours("08:00", "10:40", "13:20", "16:00"),
    });
  });

  it("are the ones the draw aims at", async () => {
    await challengeWith(12);
    const { readTeamHours } = await import("../../src/modules/queue/wish-hours.js");
    const { loadDrawState } = await import("../../src/modules/queue/draw-state.js");
    const { input } = await loadDrawState(pool, false, {});
    expect(input.teams).toHaveLength(12);
    expect(new Set(input.teams.map((team) => team.firstWithin))).toEqual(new Set([120]));
    expect((await readTeamHours(pool, [repoId])).get(repoId)?.firstWithin).toBe(120);
  });
});

describe("from when teams can choose", () => {
  const opens = (when: string | null) =>
    pool.query(`UPDATE queue_settings SET wish_opens_at = $1 WHERE id = 1`, [when]);

  it("says when, refuses the change until then and keeps what was chosen", async () => {
    expect((await ask({ presentationTimingPreference: "late" })).statusCode).toBe(200);
    await opens("2099-01-02T17:00:00Z");
    expect(await wishView()).toMatchObject({
      canEdit: false,
      drawn: false,
      opensAt: "2099-01-02T17:00:00.000Z",
    });
    const refused = await ask({ presentationTimingPreference: "early" });
    expect(refused.statusCode).toBe(409);
    expect(refused.json().error.details).toMatchObject({
      code: ERROR_REASONS.JUDGING_WISH_NOT_OPEN,
      opensAt: "2099-01-02T17:00:00.000Z",
    });
    // An old app sends back what it had: nothing changes, so nothing is refused.
    expect((await ask({ presentationTimingPreference: "late" })).statusCode).toBe(200);
    await opens("2000-01-02T17:00:00Z");
    expect(await wishView()).toMatchObject({ canEdit: true, opensAt: null });
    expect((await ask({ presentationTimingPreference: "early" })).statusCode).toBe(200);
  });

  it("does not stop staff, and says the draw first", async () => {
    await opens("2099-01-02T17:00:00Z");
    const editor = await createUserWithCapabilities([CAPABILITIES.PROJECTS_EDIT]);
    const byStaff = () =>
      app.inject({
        method: "PATCH",
        url: `/api/repos/${repoId}`,
        headers: asUser(editor),
        payload: { presentationTimingPreference: "early" },
      });
    expect((await byStaff()).statusCode).toBe(200);
    await queued("waiting");
    expect(await wishView()).toMatchObject({ canEdit: false, drawn: true, opensAt: null });
    const refused = await ask({ presentationTimingPreference: "late" });
    expect(refused.json().error.details.code).toBe(ERROR_REASONS.JUDGING_WISH_CLOSED);
  });

  it("is set by queue administrators, before the judging starts, and audited", async () => {
    const admin = await createUserWithCapabilities([
      CAPABILITIES.QUEUE_ADMIN,
      CAPABILITIES.QUEUE_OPERATE,
    ]);
    const save = (wishOpensAt: string | null, userId = admin) =>
      app.inject({
        method: "PATCH",
        url: "/api/queue/settings",
        headers: asUser(userId),
        payload: { wishOpensAt },
      });
    expect((await save("2100-05-09T17:00:00Z", member)).statusCode).toBe(403);
    const saved = await save("2100-05-09T17:00:00Z");
    expect(saved.json()).toMatchObject({
      wish_opens_at: "2100-05-09T17:00:00.000Z",
      schedule_start_at: at("08:00"),
    });
    const { rows } = await pool.query(
      `SELECT before, after FROM audit_log WHERE entity_type = 'queue_settings' ORDER BY id DESC LIMIT 1`,
    );
    expect(rows[0].before.wish_opens_at).toBeNull();
    expect(new Date(rows[0].after.wish_opens_at).toISOString()).toBe("2100-05-09T17:00:00.000Z");

    const late = await save("2100-05-10T08:00:00Z");
    expect(late.statusCode).toBe(400);
    expect(late.json().error.details.code).toBe(ERROR_REASONS.JUDGING_WISH_OPENS_TOO_LATE);
    // The start cannot move before it either, from the event dates.
    const moved = await app.inject({
      method: "PATCH",
      url: "/api/event/dates",
      headers: asUser(admin),
      payload: { judgingStartsAt: "2100-05-09T16:00:00Z" },
    });
    expect(moved.statusCode).toBe(400);
    expect(moved.json().error.details.code).toBe(ERROR_REASONS.JUDGING_WISH_OPENS_TOO_LATE);
    expect((await save(null)).json().wish_opens_at).toBeNull();
  });
});

describe("the judging time a team asks for", () => {
  it("can change after submitting and once hacking is over, but nothing else can", async () => {
    await setHackingWindow(false);
    expect((await ask({ presentationTimingPreference: "late" })).statusCode).toBe(200);
    const more = await ask({ presentationTimingPreference: "early", name: "Otro nombre" });
    expect(more.statusCode).toBe(403);
    const { rows } = await pool.query(
      `SELECT name, presentation_timing_preference AS wish FROM repos WHERE id = $1`,
      [repoId],
    );
    expect(rows[0]).toEqual({ name: "Mareas", wish: "late" });
  });

  it("is only for the team", async () => {
    const outsider = await createUser();
    expect((await ask({ presentationTimingPreference: "late" }, outsider)).statusCode).toBe(403);
    await pool.query(`UPDATE submissions SET status = 'invited' WHERE user_id = $1`, [member]);
    expect((await ask({ presentationTimingPreference: "late" })).statusCode).toBe(403);
  });

  it("closes with the draw, for the team and for staff, and opens if the queue is cleared", async () => {
    await queued("waiting");
    expect(await wishView()).toMatchObject({ canEdit: false, drawn: true, several: false });
    // With its places, the team has real times; only which presentation it asked for is left.
    await challengeWith(12);
    await enter(await createChallenge("Otro"), [repoId]);
    expect(await wishView()).toMatchObject({ several: true, times: null, allBefore: null });
    const editor = await createUserWithCapabilities([CAPABILITIES.PROJECTS_EDIT]);
    const byStaff = await app.inject({
      method: "PATCH",
      url: `/api/repos/${repoId}`,
      headers: asUser(editor),
      payload: { presentationTimingPreference: "early" },
    });
    for (const refused of [await ask({ presentationTimingPreference: "early" }), byStaff]) {
      expect(refused.statusCode).toBe(409);
      expect(refused.json().error.details.code).toBe(ERROR_REASONS.JUDGING_WISH_CLOSED);
    }

    await pool.query(`UPDATE queue_entries SET status = 'cancelled', position = NULL`);
    expect(await wishView()).toMatchObject({ canEdit: true, drawn: false });
    expect((await ask({ presentationTimingPreference: "early" })).statusCode).toBe(200);
  });

  it("is not shown to people outside the team", async () => {
    await pool.query(
      `UPDATE editions SET project_gallery_opens_at = now() - interval '1 hour',
              project_gallery_audience = 'public' WHERE is_current`,
    );
    const gallery = await app.inject({ method: "GET", url: `/api/public/projects/${repoId}` });
    expect(gallery.statusCode).toBe(200);
    expect(gallery.json()).not.toHaveProperty("judgingWish");
  });
});
