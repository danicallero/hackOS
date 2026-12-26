import "./env.js";
import { CAPABILITIES } from "@hackos/shared/capabilities";
import { ERROR_REASONS } from "@hackos/shared/error-reasons";
import { beforeEach, describe, expect, it } from "vitest";
import type { App } from "../../src/app.js";
import { pool } from "../../src/db/pool.js";
import { asUser, createUser, createUserWithCapabilities, useTestApp } from "../helpers.js";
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
    `UPDATE queue_settings SET schedule_start_at = '2100-05-10T08:00:00Z',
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

describe("the judging time a team asks for", () => {
  it("offers the thirds of the judging hours", async () => {
    expect(await wishView()).toEqual({
      canEdit: true,
      drawn: false,
      times: {
        early: { from: "2100-05-10T08:00:00.000Z", until: "2100-05-10T09:30:00.000Z" },
        middle: { from: "2100-05-10T09:30:00.000Z", until: "2100-05-10T11:00:00.000Z" },
        late: { from: "2100-05-10T11:00:00.000Z", until: "2100-05-10T12:30:00.000Z" },
      },
    });
    await pool.query(`UPDATE queue_settings SET schedule_end_at = NULL WHERE id = 1`);
    expect(await wishView()).toMatchObject({ canEdit: true, times: null });
  });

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
    expect(await wishView()).toMatchObject({ canEdit: false, drawn: true });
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
      `UPDATE event_config SET project_gallery_opens_at = now() - interval '1 hour',
              project_gallery_audience = 'public' WHERE id = 1`,
    );
    const gallery = await app.inject({ method: "GET", url: `/api/public/projects/${repoId}` });
    expect(gallery.statusCode).toBe(200);
    expect(gallery.json()).not.toHaveProperty("judgingWish");
  });
});
