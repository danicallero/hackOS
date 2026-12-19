import "./env.js";
import { describe, expect, it } from "vitest";
import { pool } from "../../src/db/pool.js";
import { asUser, createUser, useTestApp } from "../helpers.js";

const getApp = useTestApp();

describe("representative invite links (H8, H43)", () => {
  it("scopes creation, listing and withdrawal and redeems into the right company", async () => {
    const app = await getApp();
    const rep = await createUser();
    const claimant = await createUser();
    const { rows } = await pool.query(
      "INSERT INTO enterprises (name) VALUES ('One'), ('Two') RETURNING id",
    );
    const own = Number(rows[0].id);
    const other = Number(rows[1].id);
    await pool.query("INSERT INTO sponsors (enterprise_id, user_id) VALUES ($1, $2)", [own, rep]);
    const base = (id: number) => `/api/enterprises/${id}/invite-links`;
    const headers = { ...asUser(rep), "idempotency-key": "representative-invite" };
    const created = await app.inject({ method: "POST", url: base(own), headers });
    expect(created.statusCode).toBe(201);
    const link = created.json();
    const replay = await app.inject({ method: "POST", url: base(own), headers });
    expect(replay.statusCode).toBe(201);
    expect(replay.headers["idempotency-replayed"]).toBe("true");
    expect(replay.json()).toEqual(link);
    expect(
      (await app.inject({ method: "GET", url: base(own), headers: asUser(rep) })).json(),
    ).toEqual([link]);
    expect(
      (await app.inject({ method: "GET", url: base(other), headers: asUser(rep) })).statusCode,
    ).toBe(403);
    expect(
      (await app.inject({ method: "POST", url: base(other), headers: asUser(rep) })).statusCode,
    ).toBe(403);
    expect(
      (
        await app.inject({
          method: "POST",
          url: `${base(other)}/${link.id}/withdraw`,
          headers: asUser(rep),
        })
      ).statusCode,
    ).toBe(403);
    const foreign = await pool.query(
      `INSERT INTO user_invite_links (token, kind, enterprise_id, created_by, role_ids, max_redeems, expires_at)
       VALUES ('other-company-token', 'sponsor', $1, $2, '{}', 10, now() + interval '7 days'),
              ('role-bearing-token', 'sponsor', $3, $2, ARRAY[1], 10, now() + interval '7 days') RETURNING id`,
      [other, rep, own],
    );
    for (const row of foreign.rows) {
      expect(
        (
          await app.inject({
            method: "POST",
            url: `${base(own)}/${row.id}/withdraw`,
            headers: asUser(rep),
          })
        ).statusCode,
      ).toBe(404);
    }
    expect(
      (await app.inject({ method: "GET", url: base(own), headers: asUser(rep) })).json(),
    ).toEqual([link]);
    const redeemed = await app.inject({
      method: "POST",
      url: "/api/invites/link-account",
      headers: asUser(claimant),
      payload: { token: link.token, shirtSize: "M" },
    });
    expect(redeemed.statusCode).toBe(200);
    const membership = await pool.query("SELECT enterprise_id FROM sponsors WHERE user_id = $1", [
      claimant,
    ]);
    expect(membership.rows.map((row) => row.enterprise_id)).toEqual([own]);
    expect(
      (
        await app.inject({
          method: "POST",
          url: `${base(own)}/${link.id}/withdraw`,
          headers: asUser(rep),
        })
      ).statusCode,
    ).toBe(200);
    expect(
      (await app.inject({ method: "GET", url: base(own), headers: asUser(rep) })).json(),
    ).toEqual([]);
    const audits = await pool.query(
      "SELECT action FROM audit_log WHERE entity_type = 'user_invite_link' AND entity_id = $1 ORDER BY id",
      [link.id],
    );
    expect(audits.rows.map((row) => row.action)).toEqual(["create", "accept", "withdraw"]);
  });
});
