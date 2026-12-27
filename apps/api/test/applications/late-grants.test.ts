import "./env.js";
import { CAPABILITIES } from "@hackos/shared/capabilities";
import { beforeEach, describe, expect, it } from "vitest";
import { pool } from "../../src/db/pool.js";
import { asUser, createUser, createUserWithCapabilities, useTestApp } from "../helpers.js";
import { createApplication } from "./fixtures.js";

/** H10/H12 */

const getApp = useTestApp();
let decider: number;

beforeEach(async () => {
  decider = await createUserWithCapabilities([CAPABILITIES.APPLICATIONS_DECIDE]);
});

const past = () => new Date(Date.now() - 60_000).toISOString();
const future = () => new Date(Date.now() + 3_600_000).toISOString();

async function inject(
  userId: number,
  method: "GET" | "PUT" | "POST" | "DELETE",
  url: string,
  payload?: object,
) {
  const a = await getApp();
  return a.inject({ method, url, headers: asUser(userId), ...(payload ? { payload } : {}) });
}

const grant = (appId: number, userId: number, body: object = {}) =>
  inject(decider, "PUT", `/api/applications/${appId}/late-grants/${userId}`, body);
const draft = (userId: number, appId: number) =>
  inject(userId, "PUT", `/api/applications/${appId}/response`, {
    responses: { motivation: "yes" },
  });
const submit = (userId: number, appId: number) =>
  inject(userId, "POST", `/api/applications/${appId}/response/submit`, {
    food_intolerances: [],
    shirt_size: "M",
  });

describe("late submission permits (H10, H12)", () => {
  it("lets an account without a response apply once to that closed form only", async () => {
    const appId = await createApplication({ close_at: past() });
    const otherId = await createApplication({ name: "Other", close_at: past() });
    const userId = await createUser({ emailVerified: true });
    expect((await draft(userId, appId)).statusCode).toBe(409);

    expect((await grant(appId, userId)).statusCode).toBe(204);
    const listed = (await inject(userId, "GET", "/api/public/applications")).json();
    expect(listed.applications.map((f: { id: number }) => f.id)).toEqual([appId]);
    expect(listed.applications[0].late_grant).toBe(true);
    expect((await inject(userId, "GET", `/api/public/applications/${appId}`)).statusCode).toBe(200);
    expect((await draft(userId, otherId)).statusCode).toBe(409);
    expect((await draft(userId, appId)).statusCode).toBe(200);

    const submitted = await submit(userId, appId);
    expect(submitted.statusCode).toBe(200);
    expect(submitted.json().response.status).toBe("review");
    const { rows } = await pool.query(`SELECT 1 FROM application_late_grants`);
    expect(rows).toHaveLength(0);
    expect((await grant(appId, userId)).statusCode).toBe(409);
  });

  it("reopens an existing draft and auto-accepts when asked", async () => {
    const appId = await createApplication({ close_at: future() });
    const userId = await createUser({ emailVerified: true });
    expect((await draft(userId, appId)).statusCode).toBe(200);
    await pool.query(`UPDATE applications SET close_at = $2 WHERE id = $1`, [appId, past()]);
    expect((await submit(userId, appId)).statusCode).toBe(409);

    expect((await grant(appId, userId, { auto_accept: true })).statusCode).toBe(204);
    const mine = (await inject(userId, "GET", "/api/me/applications")).json();
    expect(mine.responses[0].closed).toBe(false);
    const submitted = await submit(userId, appId);
    expect(submitted.statusCode).toBe(200);
    expect(submitted.json().response.status).toBe("accepted");
  });

  it("keeps the stored terms a new request leaves out (#2037)", async () => {
    const appId = await createApplication({ close_at: past() });
    const userId = await createUser({ emailVerified: true });
    const terms = async () =>
      (await pool.query(`SELECT auto_accept, expires_at FROM application_late_grants`)).rows[0];
    await grant(appId, userId, { auto_accept: true, expires_at: future() });
    const before = await terms();

    expect((await grant(appId, userId)).statusCode).toBe(204);
    expect(await terms()).toEqual(before);
    expect((await grant(appId, userId, { expires_at: null })).statusCode).toBe(204);
    expect(await terms()).toEqual({ auto_accept: true, expires_at: null });

    await pool.query(`UPDATE application_late_grants SET expires_at = $1`, [past()]);
    expect((await grant(appId, userId, { auto_accept: false })).statusCode).toBe(400);
  });

  it("stops working once expired or revoked, and audits both actions", async () => {
    const appId = await createApplication({ close_at: past() });
    const userId = await createUser({ emailVerified: true });
    expect((await grant(appId, userId, { expires_at: past() })).statusCode).toBe(400);
    expect((await grant(appId, userId, { expires_at: future() })).statusCode).toBe(204);
    await pool.query(`UPDATE application_late_grants SET expires_at = $1`, [past()]);
    expect((await draft(userId, appId)).statusCode).toBe(409);
    const list = await inject(decider, "GET", `/api/applications/${appId}/late-grants`);
    expect(list.json().grants[0]).toMatchObject({ user_id: userId, expired: true });

    const url = `/api/applications/${appId}/late-grants/${userId}`;
    expect((await inject(decider, "DELETE", url)).statusCode).toBe(204);
    expect((await inject(decider, "DELETE", url)).statusCode).toBe(404);
    const { rows } = await pool.query(
      `SELECT action FROM audit_log WHERE entity_type = 'application_late_grant' ORDER BY id`,
    );
    expect(rows.map((row) => row.action)).toEqual(["granted", "revoked"]);
  });

  it("searches only accounts that have not submitted, and requires decide", async () => {
    const appId = await createApplication({ close_at: future() });
    const done = await createUser({ emailVerified: true });
    await draft(done, appId);
    await submit(done, appId);
    const idle = await createUser({ emailVerified: true });
    const url = `/api/applications/${appId}/late-grants/candidates`;
    const found = (await inject(decider, "GET", url)).json().users;
    const ids = found.map((u: { id: number }) => u.id);
    expect(ids).toContain(idle);
    expect(ids).not.toContain(done);
    expect((await inject(idle, "GET", url)).statusCode).toBe(403);
    expect(
      (await inject(idle, "PUT", `/api/applications/${appId}/late-grants/${idle}`, {})).statusCode,
    ).toBe(403);
  });
});
