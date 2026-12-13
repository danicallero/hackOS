import "./env.js";
import { CAPABILITIES } from "@hackos/shared/capabilities";
import { describe, expect, it } from "vitest";
import type { App } from "../../src/app.js";
import { createApplication } from "../applications/fixtures.js";
import {
  assignRole,
  asUser,
  createRole,
  createUser,
  createUserWithCapabilities,
  seedAttendeeRoles,
  useTestApp,
} from "../helpers.js";

const getApp = useTestApp();

async function setPosition(roleId: number, position: number): Promise<void> {
  const { pool } = await import("../../src/db/pool.js");
  await pool.query(`UPDATE roles SET position = $2 WHERE id = $1`, [roleId, position]);
}

async function inviteManager(): Promise<number> {
  const manager = await createUser();
  const role = await createRole([CAPABILITIES.INVITES_MANAGE, CAPABILITIES.QUEUE_OPERATE]);
  await setPosition(role, 5_000);
  await assignRole(manager, role);
  return manager;
}

function postInvite(a: App, actor: number, roleIds: number[], email: string) {
  return a.inject({
    method: "POST",
    url: "/api/invites",
    headers: asUser(actor),
    payload: { email, kind: "staff", roleIds },
  });
}

describe("invite role authority covers every pre-assigned role (H8, H10)", () => {
  it("accepts roles below the caller whose capabilities the caller holds", async () => {
    const a = await getApp();
    const manager = await inviteManager();
    const low = await createRole([CAPABILITIES.QUEUE_OPERATE]);
    await setPosition(low, 10);
    expect((await postInvite(a, manager, [low], "ok-roles@example.com")).statusCode).toBe(201);
  });

  it("refuses when only a later role is positioned at or above the caller", async () => {
    const a = await getApp();
    const manager = await inviteManager();
    const low = await createRole([CAPABILITIES.QUEUE_OPERATE]);
    const high = await createRole([CAPABILITIES.QUEUE_OPERATE]);
    await setPosition(low, 10);
    await setPosition(high, 5_001);
    const res = await postInvite(a, manager, [low, high], "high-role@example.com");
    expect(res.statusCode).toBe(403);
  });

  it("refuses when only a later role grants a capability the caller lacks", async () => {
    const a = await getApp();
    const manager = await inviteManager();
    const low = await createRole([CAPABILITIES.QUEUE_OPERATE]);
    const foreign = await createRole([CAPABILITIES.USERS_WRITE]);
    await setPosition(low, 10);
    await setPosition(foreign, 20);
    const res = await postInvite(a, manager, [low, foreign], "foreign-cap@example.com");
    expect(res.statusCode).toBe(403);
    expect(res.json().error.details.reason).toBe("capability_possession");
  });

  it("applies to reusable links as well", async () => {
    const a = await getApp();
    const manager = await inviteManager();
    const foreign = await createRole([CAPABILITIES.USERS_WRITE]);
    await setPosition(foreign, 20);
    const res = await a.inject({
      method: "POST",
      url: "/api/invites/user-links",
      headers: asUser(manager),
      payload: { kind: "staff", roleIds: [foreign], maxRedeems: 1, expiresInMinutes: null },
    });
    expect(res.statusCode).toBe(403);
  });
});

describe("invite acceptance creates the account in its own transaction (H1, H10)", () => {
  const password = "polonium-1898!";

  it("a reusable link account signs in, is unverified and gets a working verification link", async () => {
    const a = await getApp();
    const manager = await inviteManager();
    const { pool } = await import("../../src/db/pool.js");
    const link = await a.inject({
      method: "POST",
      url: "/api/invites/user-links",
      headers: asUser(manager),
      payload: {
        kind: "participant",
        applicationId: await createApplication(),
        maxRedeems: 1,
        expiresInMinutes: null,
      },
    });
    expect(link.statusCode).toBe(201);

    const accepted = await a.inject({
      method: "POST",
      url: "/api/invites/accept",
      payload: {
        token: link.json().token,
        email: "Link.User@Example.com",
        name: "Link",
        surname: "User",
        password,
        shirtSize: "M",
      },
    });
    expect(accepted.statusCode).toBe(201);
    const userId = accepted.json().userId;

    const { rows } = await pool.query(
      `SELECT u.email, u.email_verified, ac.provider_id, ac.account_id
         FROM users u JOIN accounts ac ON ac.user_id = u.id WHERE u.id = $1`,
      [userId],
    );
    expect(rows).toEqual([
      {
        email: "link.user@example.com",
        email_verified: false,
        provider_id: "credential",
        account_id: String(userId),
      },
    ]);

    const login = await a.inject({
      method: "POST",
      url: "/api/auth/sign-in/email",
      payload: { email: "link.user@example.com", password },
    });
    expect(login.statusCode).toBe(200);

    const { rows: outbox } = await pool.query(
      `SELECT payload FROM notification_outbox
        WHERE user_id = $1 AND payload->>'template' = 'auth.verify'`,
      [userId],
    );
    expect(outbox).toHaveLength(1);
    const verifyUrl = new URL(outbox[0].payload.vars.verifyUrl as string);
    const token = new URLSearchParams(verifyUrl.hash.slice(1)).get("token") as string;
    const verified = await a.inject({
      method: "POST",
      url: "/api/auth/verify-email/confirm",
      headers: {
        origin: "http://localhost:3001",
        "content-type": "application/x-www-form-urlencoded",
      },
      payload: new URLSearchParams({ token, callback: "/verify-email?verified=1" }).toString(),
    });
    expect(verified.statusCode).toBeLessThan(400);
    const { rows: after } = await pool.query(`SELECT email_verified FROM users WHERE id = $1`, [
      userId,
    ]);
    expect(after[0].email_verified).toBe(true);
  });

  it("an email already registered is a conflict and leaves the link unconsumed", async () => {
    const a = await getApp();
    const manager = await inviteManager();
    const { pool } = await import("../../src/db/pool.js");
    await createUser({ email: "taken-link@example.com" });
    const link = await a.inject({
      method: "POST",
      url: "/api/invites/user-links",
      headers: asUser(manager),
      payload: {
        kind: "participant",
        applicationId: await createApplication(),
        maxRedeems: 1,
        expiresInMinutes: null,
      },
    });
    const res = await a.inject({
      method: "POST",
      url: "/api/invites/accept",
      payload: {
        token: link.json().token,
        email: "taken-link@example.com",
        name: "A",
        surname: "B",
        password,
        shirtSize: "M",
      },
    });
    expect(res.statusCode).toBe(409);
    const { rows } = await pool.query(
      `SELECT redeemed_count FROM user_invite_links WHERE id = $1`,
      [link.json().id],
    );
    expect(Number(rows[0].redeemed_count)).toBe(0);
  });

  it("a role deleted after the invite was issued is not granted", async () => {
    const a = await getApp();
    const manager = await inviteManager();
    const { pool } = await import("../../src/db/pool.js");
    const low = await createRole([CAPABILITIES.QUEUE_OPERATE]);
    await setPosition(low, 10);
    const created = await postInvite(a, manager, [low], "deleted-role@example.com");
    expect(created.statusCode).toBe(201);
    await pool.query(`UPDATE roles SET deleted_at = now() WHERE id = $1`, [low]);
    const accepted = await a.inject({
      method: "POST",
      url: "/api/invites/accept",
      payload: { token: created.json().token, name: "D", surname: "R", password },
    });
    expect(accepted.statusCode).toBe(201);
    const { rowCount } = await pool.query(
      `SELECT 1 FROM user_roles WHERE user_id = $1 AND role_id = $2`,
      [accepted.json().userId, low],
    );
    expect(rowCount).toBe(0);
  });
});

describe("staff email change (H8, H53)", () => {
  async function editor(): Promise<number> {
    const user = await createUser();
    const role = await createRole([CAPABILITIES.USERS_WRITE]);
    await setPosition(role, 5_000);
    await assignRole(user, role);
    return user;
  }

  function patchEmail(a: App, actor: number, target: number, email: string) {
    return a.inject({
      method: "PATCH",
      url: `/api/users/${target}/email`,
      headers: asUser(actor),
      payload: { email },
    });
  }

  it("refuses a target holding a role at or above the caller or with capabilities the caller lacks", async () => {
    const a = await getApp();
    const actor = await editor();
    const above = await createUser({ email: "above@example.test" });
    const aboveRole = await createRole([CAPABILITIES.USERS_WRITE]);
    await setPosition(aboveRole, 9_000);
    await assignRole(above, aboveRole);
    expect((await patchEmail(a, actor, above, "above-new@example.test")).statusCode).toBe(403);

    const foreign = await createUser({ email: "foreign@example.test" });
    const foreignRole = await createRole([CAPABILITIES.PERMISSIONS_MANAGE]);
    await setPosition(foreignRole, 10);
    await assignRole(foreign, foreignRole);
    const res = await patchEmail(a, actor, foreign, "foreign-new@example.test");
    expect(res.statusCode).toBe(403);
    expect(res.json().error.details.reason).toBe("capability_possession");

    const { pool } = await import("../../src/db/pool.js");
    const { rows } = await pool.query(`SELECT email FROM users WHERE id = ANY($1::int[])`, [
      [above, foreign],
    ]);
    expect(rows.map((r) => r.email).sort()).toEqual(["above@example.test", "foreign@example.test"]);
  });

  it("refuses a target holding a protected role", async () => {
    const a = await getApp();
    const actor = await editor();
    const target = await createUser();
    const protectedRole = await createRole([], { isProtected: true });
    await setPosition(protectedRole, 10);
    await assignRole(target, protectedRole);
    expect((await patchEmail(a, actor, target, "prot-new@example.test")).statusCode).toBe(403);
  });

  it("revokes the target's sessions and pending reset links, keeping the caller's own session", async () => {
    const a = await getApp();
    const actor = await editor();
    const target = await createUser({ email: "sessions@example.test" });
    const { pool } = await import("../../src/db/pool.js");
    await pool.query(
      `INSERT INTO sessions (user_id, token, expires_at) VALUES ($1, 'target-token', now() + interval '1 day')`,
      [target],
    );
    await pool.query(
      `INSERT INTO verifications (identifier, value, expires_at)
       VALUES ('reset-password:abc', $1, now() + interval '1 day'),
              ('reset-password:other', '999999', now() + interval '1 day')`,
      [String(target)],
    );
    expect((await patchEmail(a, actor, target, "sessions-new@example.test")).statusCode).toBe(200);
    expect((await pool.query(`SELECT 1 FROM sessions WHERE user_id = $1`, [target])).rowCount).toBe(
      0,
    );
    const { rows } = await pool.query(`SELECT identifier FROM verifications`);
    expect(rows.map((r) => r.identifier)).toEqual(["reset-password:other"]);
  });

  it("lets a user change their own address without the role checks and keeps their session", async () => {
    const a = await getApp();
    const self = await createUserWithCapabilities([CAPABILITIES.USERS_WRITE]);
    const { pool } = await import("../../src/db/pool.js");
    await pool.query(
      `INSERT INTO sessions (user_id, token, expires_at) VALUES ($1, 'self-token', now() + interval '1 day')`,
      [self],
    );
    const res = await a.inject({
      method: "PATCH",
      url: `/api/users/${self}/email`,
      headers: { ...asUser(self), authorization: "Bearer self-token" },
      payload: { email: "self-new@example.test" },
    });
    expect(res.statusCode).toBe(200);
    expect((await pool.query(`SELECT 1 FROM sessions WHERE token = 'self-token'`)).rowCount).toBe(
      1,
    );
  });
});

describe("self-service removal PIN attempts (H54)", () => {
  async function verifiedUserWithPin(a: App): Promise<{ user: number; pin: string }> {
    const { pool } = await import("../../src/db/pool.js");
    const user = await createUser({ emailVerified: true });
    const issued = await a.inject({
      method: "POST",
      url: "/api/me/removal-pin",
      headers: asUser(user),
    });
    expect(issued.statusCode).toBe(200);
    const { rows } = await pool.query(
      `SELECT payload FROM notification_outbox
        WHERE user_id = $1 AND payload->>'template' = 'auth.accountRemovalPin'`,
      [user],
    );
    return { user, pin: rows[0].payload.vars.pin as string };
  }

  function remove(a: App, user: number, securityPin: string, key: string) {
    return a.inject({
      method: "DELETE",
      url: "/api/me",
      headers: { ...asUser(user), "idempotency-key": key },
      payload: { securityPin },
    });
  }

  it("persists wrong attempts and burns the challenge after five", async () => {
    const a = await getApp();
    const { pool } = await import("../../src/db/pool.js");
    const { user, pin } = await verifiedUserWithPin(a);
    const wrong = pin === "000000" ? "000001" : "000000";

    for (let i = 1; i <= 5; i++) {
      const res = await remove(a, user, wrong, `wrong-${i}`);
      expect(res.statusCode).toBe(400);
      expect(res.json().error.details.code).toBe("removal_pin_invalid");
      const { rows } = await pool.query(
        `SELECT attempts FROM account_removal_pin_challenges WHERE user_id = $1`,
        [user],
      );
      expect(rows[0].attempts).toBe(i);
    }

    const correctAfterBurn = await remove(a, user, pin, "correct-after-burn");
    expect(correctAfterBurn.statusCode).toBe(400);
    expect((await pool.query(`SELECT 1 FROM users WHERE id = $1`, [user])).rowCount).toBe(1);
  });

  it("allows a new PIN after an exhausted challenge only once the cooldown has passed", async () => {
    const a = await getApp();
    const { pool } = await import("../../src/db/pool.js");
    const { user, pin } = await verifiedUserWithPin(a);
    const wrong = pin === "000000" ? "000001" : "000000";
    for (let i = 1; i <= 5; i++) await remove(a, user, wrong, `burn-${i}`);

    const tooSoon = await a.inject({
      method: "POST",
      url: "/api/me/removal-pin",
      headers: asUser(user),
    });
    expect(tooSoon.statusCode).toBe(429);

    await pool.query(
      `UPDATE account_removal_pin_challenges SET created_at = now() - interval '2 minutes'
        WHERE user_id = $1`,
      [user],
    );
    const later = await a.inject({
      method: "POST",
      url: "/api/me/removal-pin",
      headers: asUser(user),
    });
    expect(later.statusCode).toBe(200);
  });

  it("rate-limits credential attempts per account at ten an hour", async () => {
    const a = await getApp();
    const { user, pin } = await verifiedUserWithPin(a);
    const wrong = pin === "000000" ? "000001" : "000000";
    const statuses: number[] = [];
    for (let i = 1; i <= 11; i++) {
      statuses.push((await remove(a, user, wrong, `rl-${i}`)).statusCode);
    }
    expect(statuses.slice(0, 10).every((s) => s === 400)).toBe(true);
    expect(statuses[10]).toBe(429);
  });
});

describe("resend-verification cooldown is atomic (H3)", () => {
  it("lets exactly one of several concurrent attempts through", async () => {
    const { checkResendVerificationRateLimit } = await import(
      "../../src/modules/identity/rate-limit.js"
    );
    await getApp();
    const results = await Promise.all(
      Array.from({ length: 6 }, () => checkResendVerificationRateLimit("race@example.com")),
    );
    expect(results.filter((r) => r.allowed)).toHaveLength(1);
    const blocked = results.find((r) => !r.allowed);
    expect(blocked && !blocked.allowed && blocked.retryAfterSeconds).toBeGreaterThan(0);
  });

  it("releases the cooldown when the hourly cap rejects, so the reported wait is the cap's", async () => {
    const { checkResendVerificationRateLimit } = await import(
      "../../src/modules/identity/rate-limit.js"
    );
    const { valkey } = await import("../../src/lib/valkey.js");
    await getApp();
    const email = "cap@example.com";
    for (let i = 0; i < 3; i++) {
      expect((await checkResendVerificationRateLimit(email)).allowed).toBe(true);
      await valkey.del(`identity:verify-resend:cooldown:${email}`);
    }
    const capped = await checkResendVerificationRateLimit(email);
    expect(capped.allowed).toBe(false);
    expect(await valkey.exists(`identity:verify-resend:cooldown:${email}`)).toBe(0);
  });
});

describe("Better Auth send-verification-email is not served over HTTP (H3)", () => {
  it("is not reachable, while the rate-limited resend route still works", async () => {
    const a = await getApp();
    const direct = await a.inject({
      method: "POST",
      url: "/api/auth/send-verification-email",
      payload: { email: "nobody@example.com" },
    });
    expect(direct.statusCode).toBe(404);

    const resend = await a.inject({
      method: "POST",
      url: "/api/auth/resend-verification",
      payload: { email: "nobody@example.com" },
    });
    expect(resend.statusCode).toBeLessThan(400);
  });
});

describe("attendee reclassification audits the role it removes (H8, H53)", () => {
  it("writes one remove_user audit row naming the old grant mechanism", async () => {
    const a = await getApp();
    const { pool } = await import("../../src/db/pool.js");
    await seedAttendeeRoles();
    const staff = await createUserWithCapabilities([CAPABILITIES.USERS_WRITE]);
    const target = await createUser();

    const first = await a.inject({
      method: "PUT",
      url: `/api/users/${target}/attendee-role`,
      headers: asUser(staff),
      payload: { role: "participant" },
    });
    expect(first.statusCode).toBeLessThan(300);
    const second = await a.inject({
      method: "PUT",
      url: `/api/users/${target}/attendee-role`,
      headers: asUser(staff),
      payload: { role: "mentor" },
    });
    expect(second.statusCode).toBeLessThan(300);

    const { rows } = await pool.query(
      `SELECT al.before, r.name
         FROM audit_log al JOIN roles r ON r.id = al.entity_id::int
        WHERE al.entity_type = 'role' AND al.action = 'remove_user'`,
    );
    expect(rows).toHaveLength(1);
    expect(rows[0].name).toBe("Participant");
    expect(rows[0].before).toEqual({
      userId: target,
      source: "attendee_role_assigned",
    });
  });
});
