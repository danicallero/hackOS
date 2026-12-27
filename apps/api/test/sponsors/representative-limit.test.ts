import "./env.js";
import { CAPABILITIES } from "@hackos/shared/capabilities";
import { ERROR_REASONS } from "@hackos/shared/error-reasons";
import { describe, expect, it } from "vitest";
import { pool } from "../../src/db/pool.js";
import { asUser, createUser, createUserWithCapabilities, useTestApp } from "../helpers.js";

const getApp = useTestApp();

async function company(limit: number | null, representatives: number[]): Promise<number> {
  const { rows } = await pool.query(
    "INSERT INTO enterprises (name, representative_limit) VALUES ($1, $2) RETURNING id",
    [`Company ${crypto.randomUUID()}`, limit],
  );
  const id = Number(rows[0].id);
  for (const userId of representatives) {
    await pool.query("INSERT INTO sponsors (enterprise_id, user_id) VALUES ($1, $2)", [id, userId]);
  }
  return id;
}

async function link(enterpriseId: number, byRepresentative: boolean): Promise<string> {
  const token = crypto.randomUUID();
  await pool.query(
    `INSERT INTO user_invite_links (token, kind, enterprise_id, created_by_representative, role_ids, max_redeems, expires_at)
     VALUES ($1, 'sponsor', $2, $3, '{}', 10, now() + interval '7 days')`,
    [token, enterpriseId, byRepresentative],
  );
  return token;
}

async function redeem(token: string, userId: number) {
  const app = await getApp();
  return app.inject({
    method: "POST",
    url: "/api/invites/link-account",
    headers: asUser(userId),
    payload: { token, shirtSize: "M" },
  });
}

async function memberCount(enterpriseId: number): Promise<number> {
  const { rows } = await pool.query("SELECT count(*) FROM sponsors WHERE enterprise_id = $1", [
    enterpriseId,
  ]);
  return Number(rows[0].count);
}

describe("representative limit per company (H43, H46)", () => {
  it("does not count a challenge of the company as a representative", async () => {
    const id = await company(1, []);
    await pool.query("INSERT INTO challenges (enterprise_id, title) VALUES ($1, 'Reto')", [id]);
    const token = await link(id, true);
    expect((await redeem(token, await createUser())).statusCode).toBe(200);
    expect((await redeem(token, await createUser())).statusCode).toBe(409);
  });

  it("blocks a representative's link at the limit, on lookup, redemption and creation", async () => {
    const app = await getApp();
    const rep = await createUser();
    const enterpriseId = await company(1, [rep]);
    const token = await link(enterpriseId, true);

    const lookup = await app.inject({ method: "GET", url: `/api/invites/lookup?token=${token}` });
    expect(lookup.json().representativeLimitReached).toBe(true);

    const blocked = await redeem(token, await createUser());
    expect(blocked.statusCode).toBe(409);
    expect(blocked.json().error.details.code).toBe(ERROR_REASONS.REPRESENTATIVE_LIMIT_REACHED);

    const created = await app.inject({
      method: "POST",
      url: "/api/invites/accept",
      payload: {
        token,
        email: `new-${crypto.randomUUID()}@test.local`,
        name: "New",
        surname: "Person",
        password: "a-long-password",
        shirtSize: "M",
      },
    });
    expect(created.statusCode).toBe(409);
    expect(created.json().error.details.code).toBe(ERROR_REASONS.REPRESENTATIVE_LIMIT_REACHED);

    const newLink = await app.inject({
      method: "POST",
      url: `/api/enterprises/${enterpriseId}/invite-links`,
      headers: { ...asUser(rep), "idempotency-key": crypto.randomUUID() },
    });
    expect(newLink.statusCode).toBe(409);
    expect(newLink.json().error.details.code).toBe(ERROR_REASONS.REPRESENTATIVE_LIMIT_REACHED);
    expect(await memberCount(enterpriseId)).toBe(1);
  });

  it("seats people through the organisation's links and staff additions at the limit", async () => {
    const app = await getApp();
    const manager = await createUserWithCapabilities([CAPABILITIES.SPONSORS_MANAGE]);
    const enterpriseId = await company(1, [await createUser()]);

    expect((await redeem(await link(enterpriseId, false), await createUser())).statusCode).toBe(
      200,
    );

    const managerLink = await app.inject({
      method: "POST",
      url: `/api/enterprises/${enterpriseId}/invite-links`,
      headers: { ...asUser(manager), "idempotency-key": crypto.randomUUID() },
    });
    expect(managerLink.statusCode).toBe(201);
    expect((await redeem(managerLink.json().token, await createUser())).statusCode).toBe(200);

    const added = await app.inject({
      method: "POST",
      url: `/api/enterprises/${enterpriseId}/members`,
      headers: { ...asUser(manager), "idempotency-key": crypto.randomUUID() },
      payload: { userId: await createUser() },
    });
    expect(added.statusCode).toBe(201);
    expect(await memberCount(enterpriseId)).toBe(4);
  });

  it("treats a missing limit as unlimited", async () => {
    const enterpriseId = await company(null, [await createUser()]);
    const token = await link(enterpriseId, true);
    for (let i = 0; i < 3; i += 1) {
      expect((await redeem(token, await createUser())).statusCode).toBe(200);
    }
    expect(await memberCount(enterpriseId)).toBe(4);
  });

  it("lets sponsor managers set the limit, audited, and keeps members when it drops", async () => {
    const app = await getApp();
    const manager = await createUserWithCapabilities([CAPABILITIES.SPONSORS_MANAGE]);
    const rep = await createUser();
    const enterpriseId = await company(null, [rep, await createUser()]);
    const patch = (userId: number, representativeLimit: number | null) =>
      app.inject({
        method: "PATCH",
        url: `/api/enterprises/${enterpriseId}`,
        headers: { ...asUser(userId), "idempotency-key": crypto.randomUUID() },
        payload: { representativeLimit },
      });

    expect((await patch(rep, 5)).statusCode).toBe(403);
    const lowered = await patch(manager, 1);
    expect(lowered.statusCode).toBe(200);
    expect(lowered.json().representative_limit).toBe(1);
    expect(await memberCount(enterpriseId)).toBe(2);
    const { rows } = await pool.query(
      `SELECT after FROM audit_log WHERE entity_type = 'enterprise' AND entity_id = $1
        ORDER BY id DESC LIMIT 1`,
      [enterpriseId],
    );
    expect(rows[0].after).toMatchObject({ representativeLimit: 1 });

    expect((await patch(manager, null)).json().representative_limit).toBeNull();
  });

  it("gives the last seat to exactly one of two concurrent claims", async () => {
    const enterpriseId = await company(2, [await createUser()]);
    const [first, second] = [await link(enterpriseId, true), await link(enterpriseId, true)];
    const results = await Promise.all([
      redeem(first, await createUser()),
      redeem(second, await createUser()),
    ]);
    expect(results.map((result) => result.statusCode).sort()).toEqual([200, 409]);
    expect(await memberCount(enterpriseId)).toBe(2);
  });
});
