import { describe, expect, it } from "vitest";
import { pool } from "../../src/db/pool.js";
import { audit } from "../../src/lib/audit.js";
import type { AuditEntry } from "../../src/lib/audit-types.js";
import { purgeAuditOrigins } from "../../src/modules/notifications/audit-retention.js";
import {
  ageAuditEntry,
  asUser,
  createUser,
  createUserWithCapabilities,
  useTestApp,
} from "../helpers.js";

const getApp = useTestApp();

type Fields = Omit<AuditEntry, "actorId"> & { actorId: number | null };

async function write(entry: Fields): Promise<number> {
  await audit(pool, { ip: "10.0.0.1", userAgent: "Safari", ...entry } as AuditEntry);
  const { rows } = await pool.query("SELECT max(id) AS id FROM audit_log");
  return rows[0].id;
}

async function entry(id: number) {
  return (await pool.query("SELECT * FROM audit_log WHERE id = $1", [id])).rows[0];
}

async function removeAccount(userId: number, requestedBy: number) {
  const res = await (await getApp()).inject({
    method: "DELETE",
    url: `/api/users/${userId}`,
    headers: { ...asUser(requestedBy), "idempotency-key": `remove-${userId}` },
  });
  expect(res.statusCode, res.body).toBeLessThan(300);
  expect((await pool.query("SELECT 1 FROM users WHERE id = $1", [userId])).rowCount).toBe(0);
}

describe("what a removed account did stays, without the person (H53, H54)", () => {
  it("keeps their actions on others and deletes what is about them", async () => {
    await getApp();
    const admin = await createUserWithCapabilities(["*"]);
    const staff = await createUser({ name: "Uxía Carballo", email: "uxia@example.test" });
    const other = await createUser({ name: "Pau" });
    const role = { entityType: "role", entityId: 2 } as const;

    const onOther = await write({
      ...role,
      actorId: staff,
      action: "assign_user",
      after: { userId: other },
      reason: "Lo pidió Uxía",
    });
    const onThing = await write({
      entityType: "room",
      entityId: 3,
      actorId: staff,
      action: "update",
      before: { name: "Aula 1" },
      after: { name: "Aula 2" },
    });
    const named = await write({
      entityType: "announcement",
      entityId: 4,
      actorId: staff,
      action: "create",
      after: {
        audit_audience: "broadcast",
        role_ids: [],
        recipient_user_ids: [],
        intolerance_ids: [],
        title: "Pregunta a UXIA",
      },
    });
    const pointed = await write({
      entityType: "challenge_winner",
      entityId: 5,
      actorId: staff,
      action: "set",
      after: { setBy: staff, repoId: 8 },
    });
    const started = await write({
      entityType: "wallet_operation",
      entityId: 6,
      actorId: null,
      initiatedBy: staff,
      source: "system",
      action: "refresh_queued",
    });
    const own = await write({
      ...role,
      actorId: staff,
      action: "assign_user",
      after: { userId: staff },
    });
    const byOther = await write({
      ...role,
      actorId: admin,
      action: "assign_user",
      after: { userId: staff },
    });
    const invite = await write({
      entityType: "invite",
      entityId: 9,
      actorId: staff,
      action: "accept",
    });

    await removeAccount(staff, admin);

    expect(await entry(onOther)).toMatchObject({
      actor_kind: "user",
      subject_user_id: other,
      after: { userId: other },
    });
    expect(await entry(onThing)).toMatchObject({
      before: { name: "Aula 1" },
      after: { name: "Aula 2" },
    });
    // The content could tell who it was: only what was done is left.
    expect(await entry(named)).toMatchObject({ action: "create", before: null, after: null });
    expect((await entry(pointed)).after).toBeNull();
    for (const id of [onOther, onThing, named, pointed, started]) {
      expect(await entry(id)).toMatchObject({
        actor_id: null,
        initiated_by: null,
        reason: null,
        request_id: null,
        ip: null,
        user_agent: null,
      });
    }
    for (const id of [own, byOther, invite]) expect(await entry(id)).toBeUndefined();
    const { rows } = await pool.query("SELECT string_agg(al::text, ' ') AS log FROM audit_log al");
    expect(rows[0].log).not.toMatch(/ux[ií]a|carballo/i);
  });

  it("hides private values that an earlier release stored as they were", async () => {
    await getApp();
    const admin = await createUserWithCapabilities(["*"]);
    const staff = await createUser({ name: "Uxía" });
    const { rows } = await pool.query(
      `INSERT INTO audit_log (actor_id, entity_type, entity_id, action, after)
       VALUES ($1, 'role', '2', 'update', '{"notes": "private", "position": 3}') RETURNING id`,
      [staff],
    );
    await removeAccount(staff, admin);
    expect((await entry(rows[0].id)).after).toEqual({ notes: "[private]", position: 3 });
  });

  it("keeps nothing a demo account did", async () => {
    await getApp();
    const { purgeReviewFixtureAccount } = await import(
      "../../src/modules/account-removal/finalization.js"
    );
    const { withTransaction } = await import("../../src/db/pool.js");
    const demo = await createUser();
    await pool.query("UPDATE users SET is_test_account = true WHERE id = $1", [demo]);
    const id = await write({ entityType: "room", entityId: 3, actorId: demo, action: "pause" });
    await withTransaction((client) => purgeReviewFixtureAccount(client, demo));
    expect(await entry(id)).toBeUndefined();
  });
});

describe("where an entry came from is kept for 90 days (H53)", () => {
  it("clears the old ones once and leaves the rest of the entry", async () => {
    await getApp();
    const actorId = await createUser();
    const leaving = await createUser();
    const room = { entityType: "room", entityId: 3, action: "pause" } as const;
    const recent = await write({ ...room, actorId });
    const old = await write({ ...room, actorId, reason: "Descanso" });
    const pending = await write({ ...room, actorId: leaving });
    await ageAuditEntry(recent, "89 days");
    await ageAuditEntry(old, "91 days");
    await ageAuditEntry(pending, "91 days");
    await pool.query("UPDATE users SET account_state = 'removal_pending' WHERE id = $1", [leaving]);

    expect(await purgeAuditOrigins()).toBe(1);
    expect(await entry(recent)).toMatchObject({ ip: "10.0.0.1", user_agent: "Safari" });
    expect(await entry(old)).toMatchObject({
      ip: null,
      user_agent: null,
      actor_id: actorId,
      reason: "Descanso",
    });
    expect(await purgeAuditOrigins()).toBe(0);
  });

  it("goes through more than one batch, also with two workers at once", async () => {
    await getApp();
    const { rows } = await pool.query(
      `INSERT INTO audit_log (entity_type, entity_id, action, ip, created_at)
       SELECT 'room', '3', 'pause', '10.0.0.1', now() - interval '100 days'
         FROM generate_series(1, 2500) RETURNING id`,
    );
    const purged = await Promise.all([purgeAuditOrigins(), purgeAuditOrigins()]);
    await purgeAuditOrigins();
    expect(purged[0]! + purged[1]!).toBeLessThanOrEqual(rows.length);
    expect((await pool.query("SELECT 1 FROM audit_log WHERE ip IS NOT NULL")).rowCount).toBe(0);
  });
});
