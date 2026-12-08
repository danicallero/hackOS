import "./env.js";
import { CAPABILITIES } from "@hackos/shared/capabilities";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { App } from "../../src/app.js";
import { config } from "../../src/config.js";
import { logisticsStats } from "../../src/modules/logistics/stats.js";
import {
  asUser,
  createUser,
  createUserWithCapabilities,
  ensureApplicationFormVersion,
  seedAttendeeRoles,
  useTestApp,
} from "../helpers.js";

/** H54: synthetic App Store/QA fixtures are isolated, repeatable and non-statistical. */

const getApp = useTestApp();
const fixturePassword = "review-fixture-password";
const fixturePin = "246810";

beforeEach(async () => {
  config.REVIEW_FIXTURE_PASSWORD = fixturePassword;
  config.REVIEW_FIXTURE_DELETION_PIN = fixturePin;
  // H8 full-replacement: configureFixtureParticipant grants the real seeded
  // Participant role (identity/role.ts's assignAttendeeRole) instead of
  // writing manual_attendee_roles directly — truncateAll wipes the seed
  // data every test, so recreate it before regenerate() runs.
  await seedAttendeeRoles();
});

afterEach(() => {
  vi.restoreAllMocks();
  config.REVIEW_FIXTURE_PASSWORD = undefined;
  config.REVIEW_FIXTURE_DELETION_PIN = undefined;
});

async function regenerate(a: App, adminId: number, key = `review-fixtures-${crypto.randomUUID()}`) {
  const response = await a.inject({
    method: "POST",
    url: "/api/admin/review-fixtures/regenerate",
    headers: { ...asUser(adminId), "idempotency-key": key },
  });
  expect(response.statusCode).toBe(200);
  return response.json() as {
    generation: number;
    accounts: Array<{ fixtureKey: string; kind: "participant" | "staff"; email: string }>;
    staticDeletionPinConfigured: true;
  };
}

function emailOf(
  result: { accounts: Array<{ fixtureKey: string; email: string }> },
  key: string,
): string {
  const email = result.accounts.find((account) => account.fixtureKey === key)?.email;
  if (!email) throw new Error(`Missing fixture ${key}`);
  return email;
}

async function fixtureUserId(email: string): Promise<number> {
  const { pool } = await import("../../src/db/pool.js");
  const { rows } = await pool.query<{ id: number }>(`SELECT id FROM users WHERE email = $1`, [
    email,
  ]);
  expect(rows).toHaveLength(1);
  const row = rows[0];
  if (!row) throw new Error("Expected a fixture user");
  return row.id;
}

function sessionCookie(response: { headers: Record<string, unknown> }): string {
  const setCookie = response.headers["set-cookie"];
  const cookies = Array.isArray(setCookie) ? setCookie : [String(setCookie)];
  const session = cookies.find((cookie) => cookie.includes("session_token"));
  if (!session) throw new Error("Expected a session cookie");
  const [value] = session.split(";", 1);
  if (!value) throw new Error("Expected a session cookie value");
  return value;
}

describe("review fixture regeneration", () => {
  it("builds the explorer's demo graph, resets it and purges it completely (H18)", async () => {
    const a = await getApp();
    const admin = await createUserWithCapabilities([CAPABILITIES.ADMIN_ALL]);
    const { pool } = await import("../../src/db/pool.js");
    const first = await regenerate(a, admin);
    const explorerId = await fixtureUserId(emailOf(first, "participant-explorer"));

    const projects = await a.inject({
      method: "GET",
      url: "/api/me/projects",
      headers: asUser(explorerId),
    });
    expect(projects.statusCode).toBe(200);
    const mine = projects.json().projects as Array<{ name: string; submissionStatus: string }>;
    expect(mine.map((project) => [project.name, project.submissionStatus]).sort()).toEqual([
      ["Aurora Rover", "submitted"],
      ["Draft Notes", "draft"],
      ["Ember Engine", "submitted"],
      ["Nimbus Notes", "submitted"],
      ["Pixel Garden", "submitted"],
      ["Tidal Lab", "submitted"],
    ]);

    // One entry per stage; the two shared-queue entries of Aurora Rover collapse to one row.
    const queue = await a.inject({
      method: "GET",
      url: "/api/queue/me",
      headers: asUser(explorerId),
    });
    expect(queue.statusCode).toBe(200);
    const rows = queue.json() as Array<{
      repoName: string;
      status: string;
      room: { name: string } | null;
    }>;
    expect(
      rows.map((entry) => [entry.repoName, entry.status, entry.room?.name ?? null]).sort(),
    ).toEqual([
      ["Aurora Rover", "waiting", null],
      ["Ember Engine", "presenting", "Review room B"],
      ["Nimbus Notes", "called", "Review room A"],
      ["Pixel Garden", "completed", null],
      ["Tidal Lab", "in_room", "Review room A"],
    ]);

    // The gallery is fixture-scoped: only synthetic projects, every one of which opens,
    // while the real event's gallery stays closed.
    await pool.query(
      `INSERT INTO event_config (id, project_gallery_audience) VALUES (1, 'staff')
       ON CONFLICT (id) DO UPDATE SET project_gallery_opens_at = NULL,
         project_gallery_audience = 'staff'`,
    );
    const gallery = await a.inject({
      method: "GET",
      url: "/api/public/projects",
      headers: asUser(explorerId),
    });
    expect(gallery.statusCode).toBe(200);
    const items = gallery.json().items as Array<{ id: number; name: string }>;
    expect(items.map((item) => item.name).sort()).toEqual([
      "Aurora Rover",
      "Ember Engine",
      "Lumen Labs",
      "Nimbus Notes",
      "Orbit Kit",
      "Pixel Garden",
      "Synthetic participant project",
      "Tidal Lab",
    ]);
    for (const item of items) {
      const detail = await a.inject({
        method: "GET",
        url: `/api/public/projects/${item.id}`,
        headers: asUser(explorerId),
      });
      expect(detail.statusCode).toBe(200);
    }

    // Rooms and queue groups: the shared queue serves two challenges.
    const { rows: groups } = await pool.query(
      `SELECT qg.display_name, count(*)::int AS challenges
         FROM queue_groups qg
         JOIN queue_group_challenges qgc ON qgc.queue_group_id = qg.id
         JOIN challenges c ON c.id = qgc.challenge_id
        WHERE c.is_test_account = true AND c.title LIKE '%(review)'
        GROUP BY qg.id, qg.display_name
        ORDER BY qg.display_name`,
    );
    expect(groups).toEqual([
      { display_name: "Hardware challenge (review)", challenges: 1 },
      { display_name: "Open and design (shared queue)", challenges: 2 },
    ]);

    // Regeneration replaces the whole graph: nothing from generation 1 is left behind.
    await regenerate(a, admin);
    const { rows: repos } = await pool.query(
      `SELECT name FROM repos WHERE is_test_account = true ORDER BY name`,
    );
    expect(repos).toHaveLength(9);
    const { rows: rooms } = await pool.query(`SELECT name FROM rooms ORDER BY name`);
    expect(rooms.map((row) => row.name)).toEqual(["Review room A", "Review room B"]);
    const counts = await pool.query(
      `SELECT (SELECT count(*) FROM enterprises WHERE name LIKE 'Review %')::int AS enterprises,
              (SELECT count(*) FROM challenges WHERE is_test_account)::int AS challenges,
              (SELECT count(*) FROM queue_entries)::int AS entries,
              (SELECT count(*) FROM room_queue_state)::int AS room_states`,
    );
    expect(counts.rows[0]).toEqual({ enterprises: 2, challenges: 4, entries: 9, room_states: 2 });
  });

  it("requires admin capability and preserves app/ticket access for all six reviewer accounts", async () => {
    const a = await getApp();
    const ordinary = await createUserWithCapabilities([CAPABILITIES.USERS_READ]);
    const denied = await a.inject({
      method: "POST",
      url: "/api/admin/review-fixtures/regenerate",
      headers: asUser(ordinary),
    });
    expect(denied.statusCode).toBe(403);

    const admin = await createUserWithCapabilities([CAPABILITIES.ADMIN_ALL]);
    const result = await regenerate(a, admin);
    expect(result.generation).toBe(1);
    expect(result.staticDeletionPinConfigured).toBe(true);
    expect(result.accounts.map((account) => account.fixtureKey)).toEqual([
      "participant-delete",
      "participant-anonymize-outside",
      "participant-anonymize-inside",
      "staff-exit-operator",
      "participant-explorer",
      "staff-queue-operator",
    ]);

    const { pool } = await import("../../src/db/pool.js");
    const { rows: users } = await pool.query<{
      id: number;
      email: string;
      is_test_account: boolean;
    }>(
      `SELECT id, email, is_test_account
         FROM users
        WHERE email LIKE 'app-review-%@hackos.test'
        ORDER BY email`,
    );
    expect(users).toHaveLength(6);
    expect(users.every((user) => user.is_test_account)).toBe(true);
    const { rows: registry } = await pool.query(
      `SELECT fixture_key, user_id, generation
         FROM review_fixture_accounts
        WHERE user_id IS NOT NULL
        ORDER BY fixture_key`,
    );
    expect(registry).toHaveLength(6);
    expect(registry.every((row) => row.generation === 1)).toBe(true);

    // Every App Store reviewer account must retain the participant-facing app
    // entry point after event access became role-derived. The operator is
    // still a participant for this purpose: their operational capabilities do
    // not replace the entrance entitlement, and all six accounts need a
    // ticket so the published mobile build can exercise the same entry flow.
    for (const account of result.accounts) {
      const accountId = await fixtureUserId(account.email);
      const profile = await a.inject({
        method: "GET",
        url: "/api/me",
        headers: asUser(accountId),
      });
      expect(profile.statusCode).toBe(200);
      expect(profile.json()).toMatchObject({
        hasEventAccess: true,
      });
      expect(profile.json().roles).toEqual(
        expect.arrayContaining([expect.objectContaining({ eventAccess: true })]),
      );

      const ticket = await a.inject({
        method: "GET",
        url: "/api/me/ticket",
        headers: asUser(accountId),
      });
      expect(ticket.statusCode).toBe(200);
      expect(ticket.json()).toMatchObject({
        userId: accountId,
        ticketToken: expect.any(String),
      });
    }

    const staff = result.accounts.find((account) => account.fixtureKey === "staff-exit-operator");
    const inside = result.accounts.find(
      (account) => account.fixtureKey === "participant-anonymize-inside",
    );
    expect(staff).toBeDefined();
    expect(inside).toBeDefined();
    const staffId = await fixtureUserId(staff?.email ?? "");
    const { rows: badgeRows } = await pool.query<{ badge_id: string }>(
      `SELECT badge_id FROM users WHERE email = $1`,
      [inside?.email],
    );
    const badge = badgeRows[0];
    if (!badge) throw new Error("Expected an inside fixture badge");
    const lookup = await a.inject({
      method: "POST",
      url: "/api/presence/lookup",
      headers: asUser(staffId),
      payload: { badgeId: badge.badge_id },
    });
    expect(lookup.statusCode).toBe(200);

    const realUser = await createUser({
      email: "real-attendee@example.test",
      name: "Real Attendee",
    });
    await pool.query(
      `UPDATE users SET surname = 'Not Fixture', badge_id = 'real-badge' WHERE id = $1`,
      [realUser],
    );
    const hiddenSearch = await a.inject({
      method: "POST",
      url: "/api/logistics/people/search",
      headers: asUser(staffId),
      payload: { q: "real-attendee@example.test" },
    });
    expect(hiddenSearch.statusCode).toBe(200);
    expect(hiddenSearch.json().results).toEqual([]);

    const hiddenLookup = await a.inject({
      method: "POST",
      url: "/api/presence/lookup",
      headers: asUser(staffId),
      payload: { badgeId: "real-badge" },
    });
    expect(hiddenLookup.statusCode).toBe(403);
    expect(hiddenLookup.json().error.details.code).toBe("review_fixture_scope");

    const snapshot = await a.inject({
      method: "GET",
      url: "/api/scanner/snapshot",
      headers: asUser(staffId),
    });
    expect(snapshot.statusCode).toBe(200);
    expect(snapshot.json().people).toHaveLength(4);
    expect(
      snapshot
        .json()
        .people.every((person: { email: string }) => person.email.includes("@hackos.test")),
    ).toBe(true);

    const adminSearch = await a.inject({
      method: "POST",
      url: "/api/logistics/people/search",
      headers: asUser(admin),
      payload: { q: "real-attendee@example.test" },
    });
    expect(adminSearch.statusCode).toBe(200);
    expect(adminSearch.json().results).toHaveLength(1);
  });

  it("resets fixture state without rotating the reviewer login email", async () => {
    const a = await getApp();
    const admin = await createUserWithCapabilities([CAPABILITIES.ADMIN_ALL]);
    const first = await regenerate(a, admin);
    const firstEmails = new Map(
      first.accounts.map((account) => [account.fixtureKey, account.email]),
    );
    expect(first.accounts.every((account) => !/-\d+@hackos\.test$/.test(account.email))).toBe(true);

    const outsideEmail = firstEmails.get("participant-anonymize-outside");
    if (!outsideEmail) throw new Error("Expected outside fixture email");
    const outsideId = await fixtureUserId(outsideEmail);
    const { pool } = await import("../../src/db/pool.js");
    const initialLogin = await a.inject({
      method: "POST",
      url: "/api/auth/sign-in/email",
      payload: { email: outsideEmail, password: fixturePassword },
    });
    expect(initialLogin.statusCode).toBe(200);
    const initialSessionCookie = sessionCookie(initialLogin);
    await pool.query(
      `UPDATE review_fixture_accounts
          SET last_authenticated_at = clock_timestamp(), last_authenticated_ip = '203.0.113.18'
        WHERE fixture_key = 'participant-anonymize-outside'`,
    );
    await pool.query(
      `UPDATE users
          SET name = 'Changed reviewer', surname = 'Changed state', notes = 'Changed state',
              ui_prefs = '{"scheduleTable":{"columns":["email"]}}'::jsonb
        WHERE id = $1`,
      [outsideId],
    );

    const second = await regenerate(a, admin);
    expect(second.generation).toBe(2);
    expect(new Map(second.accounts.map((account) => [account.fixtureKey, account.email]))).toEqual(
      firstEmails,
    );

    const current = await pool.query<{
      email: string;
      name: string | null;
      surname: string | null;
      notes: string | null;
      ui_prefs: Record<string, unknown>;
      account_state: string;
      email_verified: boolean;
      is_test_account: boolean;
      badge_id: string | null;
    }>(
      `SELECT email, name, surname, notes, ui_prefs, account_state, email_verified,
              is_test_account, badge_id
         FROM users
        WHERE email = ANY($1::text[])
        ORDER BY email`,
      [[...firstEmails.values()]],
    );
    expect(current.rows).toHaveLength(6);
    expect(current.rows.every((row) => row.account_state === "active")).toBe(true);
    expect(current.rows.every((row) => row.email_verified && row.is_test_account)).toBe(true);
    const resetOutside = current.rows.find((row) => row.email === outsideEmail);
    expect(resetOutside).toMatchObject({
      name: "App Review",
      surname: "Anonymize Outside",
      notes: null,
      ui_prefs: {},
      badge_id: "review-2-participant-anonymize-outside",
    });

    const revokedSession = await a.inject({
      method: "GET",
      url: "/api/me",
      headers: { cookie: initialSessionCookie },
    });
    expect(revokedSession.statusCode).toBe(401);

    const status = await a.inject({
      method: "GET",
      url: "/api/admin/review-fixtures",
      headers: asUser(admin),
    });
    expect(status.statusCode).toBe(200);
    expect(status.json().accounts).toEqual(
      expect.arrayContaining(
        first.accounts.map((account) =>
          expect.objectContaining({
            fixtureKey: account.fixtureKey,
            email: account.email,
            active: true,
            lastAuthenticatedAt: null,
            lastAuthenticatedIp: null,
          }),
        ),
      ),
    );

    const tickets = await pool.query<{ email: string; token: string }>(
      `SELECT u.email, t.token
         FROM users u
         JOIN tickets t ON t.user_id = u.id
        WHERE u.email = ANY($1::text[])
        ORDER BY u.email`,
      [[...firstEmails.values()]],
    );
    expect(tickets.rows).toHaveLength(6);
    expect(tickets.rows.every((row) => row.token.length > 0)).toBe(true);

    const info = vi.spyOn(a.log, "info");
    const login = await a.inject({
      method: "POST",
      url: "/api/auth/sign-in/email",
      remoteAddress: "198.51.100.31",
      payload: { email: outsideEmail, password: fixturePassword },
    });
    expect(login.statusCode).toBe(200);
    const loginSessionCookie = sessionCookie(login);

    const directApi = await a.inject({
      method: "GET",
      url: "/api/me",
      remoteAddress: "198.51.100.32",
      headers: { cookie: loginSessionCookie },
    });
    expect(directApi.statusCode).toBe(200);
    const reviewerLogs = info.mock.calls
      .map(([fields]) => fields)
      .filter(
        (fields): fields is Record<string, unknown> =>
          typeof fields === "object" && fields !== null && "kind" in fields,
      );
    expect(reviewerLogs).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          kind: "DEBUG",
          reviewFixture: true,
          fixtureKey: "participant-anonymize-outside",
          method: "POST",
          statusCode: 200,
          ip: "198.51.100.31",
          originatingIp: "198.51.100.31",
        }),
        expect.objectContaining({
          kind: "DEBUG",
          reviewFixture: true,
          fixtureKey: "participant-anonymize-outside",
          method: "GET",
          path: "/api/me",
          statusCode: 200,
          ip: "198.51.100.32",
          originatingIp: "198.51.100.32",
        }),
      ]),
    );
  });

  it("preserves a reviewer login email carried by an older generation", async () => {
    const a = await getApp();
    const admin = await createUserWithCapabilities([CAPABILITIES.ADMIN_ALL]);
    const first = await regenerate(a, admin);
    const outside = first.accounts.find(
      (account) => account.fixtureKey === "participant-anonymize-outside",
    );
    if (!outside) throw new Error("Expected outside fixture");
    const outsideId = await fixtureUserId(outside.email);
    const legacyEmail = outside.email.replace("@hackos.test", "-1@hackos.test");
    const { pool } = await import("../../src/db/pool.js");
    await pool.query(`UPDATE users SET email = $1 WHERE id = $2`, [legacyEmail, outsideId]);

    const second = await regenerate(a, admin);
    const resetOutside = second.accounts.find(
      (account) => account.fixtureKey === "participant-anonymize-outside",
    );
    expect(second.generation).toBe(2);
    expect(resetOutside?.email).toBe(legacyEmail);
    expect(await fixtureUserId(legacyEmail)).toBe(outsideId);

    const login = await a.inject({
      method: "POST",
      url: "/api/auth/sign-in/email",
      payload: { email: legacyEmail, password: fixturePassword },
    });
    expect(login.statusCode).toBe(200);
  });

  it("refuses to take over a reserved login owned by a real account", async () => {
    const a = await getApp();
    const admin = await createUserWithCapabilities([CAPABILITIES.ADMIN_ALL]);
    const real = await createUser({ email: "app-review-participant-explorer@hackos.test" });
    const response = await a.inject({
      method: "POST",
      url: "/api/admin/review-fixtures/regenerate",
      headers: { ...asUser(admin), "idempotency-key": `reserved-${crypto.randomUUID()}` },
    });
    expect(response.statusCode).toBe(409);
    expect(response.json().error.details.code).toBe("review_fixture_email_reserved");
    const { pool } = await import("../../src/db/pool.js");
    expect((await pool.query(`SELECT 1 FROM users WHERE id = $1`, [real])).rowCount).toBe(1);
  });

  it("refuses a registry whose login belongs to another fixture", async () => {
    const a = await getApp();
    const admin = await createUserWithCapabilities([CAPABILITIES.ADMIN_ALL]);
    const first = await regenerate(a, admin);
    const { pool } = await import("../../src/db/pool.js");
    const explorerId = await fixtureUserId(emailOf(first, "participant-explorer"));
    await pool.query(
      `UPDATE review_fixture_accounts SET user_id = NULL WHERE fixture_key = 'participant-explorer'`,
    );
    await pool.query(
      `UPDATE review_fixture_accounts SET user_id = $1 WHERE fixture_key = 'participant-anonymize-outside'`,
      [explorerId],
    );
    const response = await a.inject({
      method: "POST",
      url: "/api/admin/review-fixtures/regenerate",
      headers: { ...asUser(admin), "idempotency-key": `conflict-${crypto.randomUUID()}` },
    });
    expect(response.statusCode).toBe(409);
    expect(response.json().error.details).toMatchObject({
      code: "review_fixture_registry_conflict",
      fixtureKey: "participant-explorer",
    });
  });

  it("fails closed when fixture secrets are not configured", async () => {
    const a = await getApp();
    config.REVIEW_FIXTURE_PASSWORD = undefined;
    config.REVIEW_FIXTURE_DELETION_PIN = undefined;
    const admin = await createUserWithCapabilities([CAPABILITIES.ADMIN_ALL]);
    const response = await a.inject({
      method: "POST",
      url: "/api/admin/review-fixtures/regenerate",
      headers: asUser(admin),
    });
    expect(response.statusCode).toBe(503);
    expect(response.json().error.details.code).toBe("review_fixtures_not_configured");
  });

  it("purges the accounts created by a failed regeneration so a retry succeeds (H54)", async () => {
    const a = await getApp();
    const { pool } = await import("../../src/db/pool.js");
    const { auth } = await import("../../src/modules/identity/auth.js");
    const admin = await createUserWithCapabilities([CAPABILITIES.ADMIN_ALL]);
    const signUp = auth.api.signUpEmail;
    let calls = 0;
    const spy = vi.spyOn(auth.api, "signUpEmail").mockImplementation(((
      ...args: Parameters<typeof signUp>
    ) => {
      calls += 1;
      if (calls === 3) return Promise.reject(new Error("signup unavailable"));
      return signUp(...args);
    }) as typeof signUp);
    const failed = await a.inject({
      method: "POST",
      url: "/api/admin/review-fixtures/regenerate",
      headers: { ...asUser(admin), "idempotency-key": crypto.randomUUID() },
    });
    spy.mockRestore();
    expect(failed.statusCode).toBe(500);
    const { rows: leftovers } = await pool.query(`SELECT 1 FROM users WHERE is_test_account`);
    expect(leftovers).toHaveLength(0);

    const retried = await regenerate(a, admin);
    expect(retried.accounts).toHaveLength(6);
  });

  it("keeps fixture subjects and queues out of ordinary admin reads and reports safe usage telemetry", async () => {
    const a = await getApp();
    const admin = await createUserWithCapabilities([CAPABILITIES.ADMIN_ALL]);
    const result = await regenerate(a, admin);
    const outside = result.accounts.find(
      (account) => account.fixtureKey === "participant-anonymize-outside",
    );
    if (!outside) throw new Error("Expected outside fixture");
    const outsideId = await fixtureUserId(outside.email);

    const statusBefore = await a.inject({
      method: "GET",
      url: "/api/admin/review-fixtures",
      headers: asUser(admin),
    });
    expect(statusBefore.statusCode).toBe(200);
    expect(statusBefore.json().accounts).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          fixtureKey: "participant-anonymize-outside",
          email: outside.email,
          active: true,
          lastAuthenticatedAt: null,
          lastAuthenticatedIp: null,
        }),
      ]),
    );

    const { pool } = await import("../../src/db/pool.js");
    const login = await a.inject({
      method: "POST",
      url: "/api/auth/sign-in/email",
      remoteAddress: "203.0.113.17",
      payload: { email: outside.email, password: fixturePassword },
    });
    expect(login.statusCode).toBe(200);
    const statusAfter = await a.inject({
      method: "GET",
      url: "/api/admin/review-fixtures",
      headers: asUser(admin),
    });
    expect(statusAfter.statusCode).toBe(200);
    const used = statusAfter
      .json()
      .accounts.find(
        (account: { fixtureKey: string }) => account.fixtureKey === outside.fixtureKey,
      );
    expect(used.lastAuthenticatedAt).toEqual(expect.any(String));
    expect(used.lastAuthenticatedIp).toBe("203.0.113.17");

    const ordinaryList = await a.inject({
      method: "GET",
      url: `/api/users?q=${encodeURIComponent(outside.email)}`,
      headers: asUser(admin),
    });
    expect(ordinaryList.statusCode).toBe(200);
    expect(ordinaryList.json()).toMatchObject({ users: [], total: 0 });

    const directProfile = await a.inject({
      method: "GET",
      url: `/api/users/${outsideId}`,
      headers: asUser(admin),
    });
    expect(directProfile.statusCode).toBe(404);

    const { rows: queueRows } = await pool.query<{
      challenge_id: number;
      repo_id: number;
      queue_entry_id: number;
    }>(
      `SELECT challenge_id, repo_id, queue_entry_id
         FROM review_fixture_queues
        WHERE fixture_key = 'participant-anonymize-outside'`,
    );
    expect(queueRows).toHaveLength(1);
    const queue = queueRows[0];
    if (!queue) throw new Error("Expected fixture queue");
    const { rows: groupRows } = await pool.query<{ queue_group_id: number }>(
      `SELECT queue_group_id FROM queue_group_challenges WHERE challenge_id = $1`,
      [queue.challenge_id],
    );
    expect(groupRows).toHaveLength(1);
    const queueGroupId = groupRows[0]?.queue_group_id;
    if (!queueGroupId) throw new Error("Expected fixture queue group");

    const hiddenQueue = await a.inject({
      method: "GET",
      url: `/api/queue/groups/${queueGroupId}/queue`,
      headers: asUser(admin),
    });
    expect(hiddenQueue.statusCode).toBe(404);

    const participantQueue = await a.inject({
      method: "GET",
      url: "/api/queue/me",
      headers: asUser(outsideId),
    });
    expect(participantQueue.statusCode).toBe(200);
    expect(participantQueue.json()).toHaveLength(1);
    expect(participantQueue.json()[0]).toMatchObject({
      challengeId: queue.challenge_id,
      repoId: queue.repo_id,
      entryId: queue.queue_entry_id,
    });

    // Application responses are another participant-data edge: a guessed
    // response id must not bypass the synthetic visibility boundary even when
    // the caller has the broad admin capability.
    const { rows: applicationRows } = await pool.query<{ id: number }>(
      `INSERT INTO applications (name, template)
       VALUES ('Synthetic response form', '[]'::jsonb)
       RETURNING id`,
    );
    const applicationId = applicationRows[0]?.id;
    if (!applicationId) throw new Error("Expected synthetic response form");
    const formVersionId = await ensureApplicationFormVersion(applicationId);
    const { rows: responseRows } = await pool.query<{ id: number }>(
      `INSERT INTO application_responses
         (user_id, application_id, application_form_version_id, status, responses)
       VALUES ($1, $2, $3, 'review', '{}'::jsonb)
       RETURNING id`,
      [outsideId, applicationId, formVersionId],
    );
    const responseId = responseRows[0]?.id;
    if (!responseId) throw new Error("Expected synthetic application response");

    const hiddenUserApplications = await a.inject({
      method: "GET",
      url: `/api/users/${outsideId}/applications`,
      headers: asUser(admin),
    });
    expect(hiddenUserApplications.statusCode).toBe(200);
    expect(hiddenUserApplications.json()).toEqual({ responses: [] });

    const hiddenApplicationResponses = await a.inject({
      method: "GET",
      url: `/api/applications/${applicationId}/responses`,
      headers: asUser(admin),
    });
    expect(hiddenApplicationResponses.statusCode).toBe(200);
    expect(hiddenApplicationResponses.json()).toEqual({ responses: [], active_decision_wave: 1 });

    const hiddenResponseDetail = await a.inject({
      method: "GET",
      url: `/api/responses/${responseId}`,
      headers: asUser(admin),
    });
    expect(hiddenResponseDetail.statusCode).toBe(404);

    const hiddenDecision = await a.inject({
      method: "POST",
      url: `/api/responses/${responseId}/decide`,
      headers: asUser(admin),
      payload: { decision: "accepted" },
    });
    expect(hiddenDecision.statusCode).toBe(404);

    // DSR/export rows are also participant data. A legacy row aimed at a
    // synthetic subject must not become visible through a guessed request id,
    // and a new request must fail at the subject-scope boundary.
    const { rows: requestRows } = await pool.query<{ id: number }>(
      `INSERT INTO data_subject_requests (subject_user_id, requested_by, type, status)
       VALUES ($1, $2, 'export', 'completed')
       RETURNING id`,
      [outsideId, admin],
    );
    const requestId = requestRows[0]?.id;
    if (!requestId) throw new Error("Expected synthetic data-subject request");

    const hiddenRequests = await a.inject({
      method: "GET",
      url: "/api/exports/requests",
      headers: asUser(admin),
    });
    expect(hiddenRequests.statusCode).toBe(200);
    expect(hiddenRequests.json().items).toEqual([]);

    const hiddenRequest = await a.inject({
      method: "GET",
      url: `/api/exports/requests/${requestId}`,
      headers: asUser(admin),
    });
    expect(hiddenRequest.statusCode).toBe(404);

    const refusedRequest = await a.inject({
      method: "POST",
      url: "/api/exports/requests",
      headers: { ...asUser(admin), "idempotency-key": "synthetic-export" },
      payload: { subjectUserId: outsideId, type: "export" },
    });
    expect(refusedRequest.statusCode).toBe(404);
  });

  it("uses the static PIN only for a marked fixture and deletes the fresh fixture account", async () => {
    const a = await getApp();
    const admin = await createUserWithCapabilities([CAPABILITIES.ADMIN_ALL]);
    const result = await regenerate(a, admin);
    const fixture = result.accounts.find((account) => account.fixtureKey === "participant-delete");
    expect(fixture).toBeDefined();
    const fixtureId = await fixtureUserId(fixture?.email ?? "");

    const pin = await a.inject({
      method: "POST",
      url: "/api/me/removal-pin",
      headers: asUser(fixtureId),
    });
    expect(pin.statusCode).toBe(200);
    expect(pin.json()).toEqual({ status: "static" });

    const deleted = await a.inject({
      method: "DELETE",
      url: "/api/me",
      headers: { ...asUser(fixtureId), "idempotency-key": "fixture-delete" },
      payload: { securityPin: fixturePin },
    });
    expect(deleted.statusCode).toBe(200);
    expect(deleted.json()).toEqual({ status: "completed", deleted: true });

    const { pool } = await import("../../src/db/pool.js");
    expect((await pool.query(`SELECT 1 FROM users WHERE id = $1`, [fixtureId])).rowCount).toBe(0);
    expect(
      (
        await pool.query(
          `SELECT user_id FROM review_fixture_accounts WHERE fixture_key = 'participant-delete'`,
        )
      ).rows[0].user_id,
    ).toBeNull();

    const real = await import("../../src/modules/identity/removal-pin.js");
    const realUser = await createUser();
    const realPin = await pool.connect();
    try {
      const issued = await real.issueRemovalPin(realPin, realUser);
      expect(issued.status).toBe("sent");
    } finally {
      realPin.release();
    }
  });

  it("retains an anonymized fixture's presence aggregate without an identity mapping", async () => {
    const a = await getApp();
    const admin = await createUserWithCapabilities([CAPABILITIES.ADMIN_ALL]);
    const result = await regenerate(a, admin);
    const fixture = result.accounts.find(
      (account) => account.fixtureKey === "participant-anonymize-outside",
    );
    expect(fixture).toBeDefined();
    const fixtureId = await fixtureUserId(fixture?.email ?? "");
    const { pool } = await import("../../src/db/pool.js");
    const { rows: announcementRows } = await pool.query<{ id: number }>(
      `INSERT INTO announcements (author_id, title, body)
       VALUES ($1, 'Synthetic announcement', 'Fixture-only announcement')
       RETURNING id`,
      [fixtureId],
    );
    const announcementId = announcementRows[0]?.id;
    if (!announcementId) throw new Error("Expected synthetic announcement");
    const { rows: requestRows } = await pool.query<{ id: number }>(
      `INSERT INTO data_subject_requests (subject_user_id, requested_by, type, status)
       VALUES ($1, $2, 'export', 'pending')
       RETURNING id`,
      [fixtureId, admin],
    );
    const requestId = requestRows[0]?.id;
    if (!requestId) throw new Error("Expected synthetic data-subject request");

    const response = await a.inject({
      method: "POST",
      url: "/api/me/anonymize",
      headers: { ...asUser(fixtureId), "idempotency-key": "fixture-anonymize" },
      payload: { confirm: true, securityPin: fixturePin },
    });
    expect(response.statusCode).toBe(200);
    expect(response.json()).toEqual({ status: "completed", anonymized: true });

    expect(
      (await pool.query(`SELECT 1 FROM announcements WHERE id = $1`, [announcementId])).rowCount,
    ).toBe(0);
    const { rows: scrubbedRequestRows } = await pool.query<{
      subject_user_id: number | null;
      status: string;
    }>(`SELECT subject_user_id, status FROM data_subject_requests WHERE id = $1`, [requestId]);
    expect(scrubbedRequestRows).toEqual([{ subject_user_id: null, status: "pending" }]);
    expect(
      (
        await pool.query(
          `SELECT 1 FROM audit_log
            WHERE entity_type = 'data_subject_request'
              AND entity_id = $1::text
              AND action = 'fixture_scope_marked'
              AND after ->> 'is_test_account' = 'true'`,
          [requestId],
        )
      ).rowCount,
    ).toBe(1);
    const scrubbedRequests = await a.inject({
      method: "GET",
      url: "/api/exports/requests",
      headers: asUser(admin),
    });
    expect(scrubbedRequests.statusCode).toBe(200);
    expect(scrubbedRequests.json().items).toEqual([]);

    const { rows: anonymous } = await pool.query<{
      id: string;
      guaranteed_presence_minutes: number;
      is_test_account: boolean;
    }>(
      `SELECT id, guaranteed_presence_minutes, is_test_account
         FROM anonymous_participants
        WHERE is_test_account = true`,
    );
    expect(anonymous).toHaveLength(1);
    const anonymousRow = anonymous[0];
    if (!anonymousRow) throw new Error("Expected an anonymous fixture subject");
    expect(anonymousRow.is_test_account).toBe(true);
    expect(anonymousRow.guaranteed_presence_minutes).toBeGreaterThanOrEqual(29);
    expect((await pool.query(`SELECT 1 FROM users WHERE id = $1`, [fixtureId])).rowCount).toBe(0);
    expect(
      (
        await pool.query(`SELECT 1 FROM anonymous_participant_fields WHERE value::text LIKE $1`, [
          "%participant-anonymize-outside%",
        ])
      ).rowCount,
    ).toBe(0);
    expect(
      (
        await pool.query(
          `SELECT user_id FROM review_fixture_accounts
            WHERE fixture_key = 'participant-anonymize-outside'`,
        )
      ).rows[0].user_id,
    ).toBeNull();
  });

  it("keeps synthetic accreditation and presence out of logistics statistics", async () => {
    const a = await getApp();
    const admin = await createUserWithCapabilities([CAPABILITIES.ADMIN_ALL]);
    await regenerate(a, admin);
    const stats = await logisticsStats();
    expect(stats.accreditedCount).toBe(0);
    expect(stats.currentlyPresent).toBe(0);
    expect(stats.accreditedByRole).toEqual([]);
  });
});
