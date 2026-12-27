import "./env.js";
import { CAPABILITIES } from "@hackos/shared/capabilities";
import { hashPassword } from "better-auth/crypto";
import Fastify from "fastify";
import { beforeEach, describe, expect, it } from "vitest";
import type { App } from "../../src/app.js";
import { pool } from "../../src/db/pool.js";
import { registerErrorHandler } from "../../src/lib/error-handler.js";
import { asUser, createUser, createUserWithCapabilities, useTestApp } from "../helpers.js";
import { assignBadge, issueTicket } from "../logistics/fixtures.js";
import { createChallenge, createRepoWithTeam, enqueueRepo } from "../queue/fixtures.js";

const PASSWORD = "correct-horse-9";
const STATES = ["active", "unverified", "leaving", "leavingInside", "test"] as const;
type State = (typeof STATES)[number];

const getApp = useTestApp();
let app: App;
let admin: number;
let roleId: number;
let people: Record<State, number>;

const email = (state: State) => `${state.toLowerCase()}@states.test`;

/** One person per state with the same role, badge, project, scans and password. */
beforeEach(async () => {
  app = await getApp();
  admin = await createUserWithCapabilities([CAPABILITIES.ADMIN_ALL]);
  const passwordHash = await hashPassword(PASSWORD);
  const ids: Partial<Record<State, number>> = {};
  for (const state of STATES) {
    const id = await createUser({ email: email(state), name: state });
    ids[state] = id;
    await issueTicket(id, `ticket-${state}`);
    await assignBadge(id, `BADGE-${state}`);
    await pool.query(
      `INSERT INTO accounts (user_id, account_id, provider_id, password)
       VALUES ($1, $2, 'credential', $3)`,
      [id, String(id), passwordHash],
    );
    await pool.query(`INSERT INTO check_in_logs (user_id, staff_id) VALUES ($1, $2)`, [id, admin]);
    await pool.query(
      `INSERT INTO time_logs (user_id, scanned_by, kind, scanned_at)
       VALUES ($1, $2, 'in', now() - interval '2 hours')`,
      [id, admin],
    );
  }
  people = ids as Record<State, number>;
  const role = await pool.query(`SELECT id FROM roles WHERE seed_key = 'participant'`);
  roleId = role.rows[0].id;
  const { repoId } = await createRepoWithTeam(Object.values(people));
  await enqueueRepo(await createChallenge(), repoId, 1);

  await pool.query(`UPDATE users SET email_verified = false WHERE id = $1`, [people.unverified]);
  await pool.query(`UPDATE users SET is_test_account = true WHERE id = $1`, [people.test]);
  await pool.query(
    `UPDATE users SET account_state = 'removal_pending', removal_action = 'anonymize',
            removal_started_at = now() - interval '1 hour',
            removal_expires_at = now() + interval '1 day',
            removal_requires_exit = (id = $2)
      WHERE id = ANY($1::int[])`,
    [[people.leaving, people.leavingInside], people.leavingInside],
  );
});

async function get(url: string, as = admin) {
  return app.inject({ method: "GET", url, headers: asUser(as) });
}

async function perState<T>(read: (state: State) => Promise<T>): Promise<Record<State, T>> {
  const out: Partial<Record<State, T>> = {};
  for (const state of STATES) out[state] = await read(state);
  return out as Record<State, T>;
}

function statesIn(ids: number[]): State[] {
  return STATES.filter((state) => ids.includes(people[state]));
}

describe("every account state on the main paths (H54)", () => {
  it("signs in and reads its own account", async () => {
    const signedIn = await perState(async (state) => {
      const res = await app.inject({
        method: "POST",
        url: "/api/auth/sign-in/email",
        payload: { email: email(state), password: PASSWORD },
      });
      return res.statusCode === 200;
    });
    expect(signedIn).toEqual({
      active: true,
      unverified: true,
      leaving: false,
      leavingInside: true,
      test: true,
    });
    const me = await perState(async (state) => {
      const res = await get("/api/me", people[state]);
      return [res.statusCode, res.json().accountState, res.json().hasEventAccess];
    });
    expect(me).toEqual({
      active: [200, "active", true],
      unverified: [200, "active", true],
      leaving: [200, "removal_pending", false],
      leavingInside: [200, "removal_pending", false],
      test: [200, "active", true],
    });
  });

  it("refuses a session for a removal that no longer waits for the exit", async () => {
    const signIn = (state: State, password: string) =>
      app.inject({
        method: "POST",
        url: "/api/auth/sign-in/email",
        payload: { email: email(state), password },
      });

    const refused = await signIn("leaving", PASSWORD);
    expect(refused.statusCode).toBe(403);
    expect(refused.json().error.details.code).toBe("account_removal_pending");
    expect((await signIn("leaving", "wrong-password-9")).statusCode).toBe(401);

    const recovery = await signIn("leavingInside", PASSWORD);
    const cookie = String(([] as string[]).concat(recovery.headers["set-cookie"] ?? [])[0]).split(
      ";",
    )[0]!;
    await pool.query(`UPDATE users SET removal_requires_exit = false WHERE id = $1`, [
      people.leavingInside,
    ]);
    const session = await app.inject({
      method: "GET",
      url: "/api/auth/get-session",
      headers: { cookie },
    });
    expect(session.statusCode).toBe(403);
    expect(session.json().error.details.code).toBe("account_removal_pending");
  });

  it("answers a write refused by the database as a conflict", async () => {
    const probe = Fastify();
    registerErrorHandler(probe);
    probe.post("/write", async () =>
      pool.query(`INSERT INTO user_public_profiles (user_id) VALUES ($1)`, [people.leaving]),
    );
    const res = await probe.inject({ method: "POST", url: "/write" });
    expect(res.statusCode).toBe(409);
    expect(res.json().error.details.code).toBe("account_removal_pending");
    await probe.close();
  });

  it("appears in lists, search and role members", async () => {
    const users = (await get("/api/users?limit=100")).json().users as { id: number }[];
    expect(statesIn(users.map((user) => user.id))).toEqual(["active", "unverified"]);
    const search = (await get("/api/users?q=states.test")).json().users as { id: number }[];
    expect(statesIn(search.map((user) => user.id))).toEqual(["active", "unverified"]);
    const role = (await get(`/api/roles/${roleId}`)).json();
    expect(statesIn(role.memberIds)).toEqual(["active", "unverified"]);
  });

  it("is checked in, and leaves while a removal waits for the exit", async () => {
    const lookup = await perState(
      async (state) =>
        (
          await app.inject({
            method: "POST",
            url: "/api/accreditation/lookup",
            headers: asUser(admin),
            payload: { ticketToken: `ticket-${state}` },
          })
        ).statusCode,
    );
    expect(lookup).toEqual({
      active: 200,
      unverified: 200,
      leaving: 404,
      leavingInside: 404,
      test: 404,
    });
    const scan = (kind: "in" | "out") =>
      perState(
        async (state) =>
          (
            await app.inject({
              method: "POST",
              url: "/api/presence/scan",
              headers: asUser(admin),
              payload: { badgeId: `BADGE-${state}`, kind },
            })
          ).statusCode,
      );
    expect(await scan("in")).toEqual({
      active: 409,
      unverified: 409,
      leaving: 409,
      leavingInside: 409,
      test: 404,
    });
    expect(await scan("out")).toEqual({
      active: 200,
      unverified: 200,
      leaving: 409,
      leavingInside: 200,
      test: 404,
    });
  });

  it("belongs to its team in the queue and sees it", async () => {
    const queue = await perState(async (state) => {
      const res = await get("/api/queue/me", people[state]);
      return [res.statusCode, res.statusCode === 200 ? res.json().length : 0];
    });
    expect(queue).toEqual({
      active: [200, 1],
      unverified: [200, 1],
      leaving: [403, 0],
      leavingInside: [403, 0],
      test: [200, 0],
    });
  });

  it("is in the exports", async () => {
    const csv = (await get("/api/exports/attendance.csv")).body;
    expect(STATES.filter((state) => csv.includes(email(state)))).toEqual(["active", "unverified"]);
  });

  it("is deleted when it is anonymized", async () => {
    await pool.query(
      `INSERT INTO time_logs (user_id, scanned_by, kind) SELECT unnest($1::int[]), $2, 'out'`,
      [[people.active, people.unverified, people.leavingInside], admin],
    );
    const removed = await perState(async (state) => {
      const res = await app.inject({
        method: "POST",
        url: `/api/users/${people[state]}/anonymize`,
        headers: asUser(admin),
      });
      return res.statusCode;
    });
    // `leaving` is still inside, so it waits for the exit again; test accounts are removed elsewhere.
    expect(removed).toEqual({
      active: 200,
      unverified: 200,
      leaving: 202,
      leavingInside: 200,
      test: 404,
    });
    const { rows } = await pool.query<{ id: number }>(`SELECT id FROM users`);
    expect(statesIn(rows.map((row) => row.id))).toEqual(["leaving", "test"]);
  });
});
