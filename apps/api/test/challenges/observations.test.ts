import "./env.js";
import { CAPABILITIES } from "@hackos/shared/capabilities";
import { describe, expect, it } from "vitest";
import { pool } from "../../src/db/pool.js";
import { asUser, createUser, createUserWithCapabilities, useTestApp } from "../helpers.js";
import { createOwnedChallenge } from "./fixtures.js";

/** H44/H71: a sponsor's notes on a challenge and its prizes. */

const getApp = useTestApp();

async function setup(visibility = "hidden") {
  const app = await getApp();
  const rep = await createUser();
  const id = await createOwnedChallenge(rep, "Sample challenge");
  await pool.query(`UPDATE challenges SET visibility = $2 WHERE id = $1`, [id, visibility]);
  const patch = (payload: Record<string, unknown>, user = rep) =>
    app.inject({ method: "PATCH", url: `/api/challenges/${id}`, headers: asUser(user), payload });
  return { app, rep, id, patch };
}

describe("challenge observations (H44, H71)", () => {
  it("are saved, versioned and audited, also after the reveal", async () => {
    const { rep, id, patch } = await setup("visible");

    const res = await patch({
      observations: "Needs a socket",
      prizeObservations: "Multiples of 4",
    });

    expect(res.statusCode).toBe(200);
    expect(res.json()).toMatchObject({
      observations: "Needs a socket",
      prize_observations: "Multiples of 4",
    });
    const versions = await pool.query(
      `SELECT snapshot FROM challenge_versions WHERE challenge_id = $1`,
      [id],
    );
    expect(versions.rows.at(-1)?.snapshot).toMatchObject({
      observations: "Needs a socket",
      prize_observations: "Multiples of 4",
    });
    const audit = await pool.query(
      `SELECT actor_id, changed_fields FROM audit_log
        WHERE entity_type = 'challenge' AND entity_id = $1::text`,
      [id],
    );
    expect(audit.rows).toEqual([
      { actor_id: rep, changed_fields: ["observations", "prizeObservations"] },
    ]);
  });

  it("do not open a visible challenge's public content to its sponsor", async () => {
    const { id, patch } = await setup("visible");

    const res = await patch({ observations: "Note", title: "Renamed" });

    expect(res.statusCode).toBe(403);
    const { rows } = await pool.query(`SELECT observations FROM challenges WHERE id = $1`, [id]);
    expect(rows[0].observations).toBe("");
  });

  it("reject another company's representative and oversized notes", async () => {
    const { patch } = await setup();
    const stranger = await createUser();
    await createOwnedChallenge(stranger, "Other challenge");

    expect((await patch({ observations: "Hi" }, stranger)).statusCode).toBe(403);
    expect((await patch({ observations: "x".repeat(5001) })).statusCode).toBe(400);
  });

  it("can be given on creation and never reach the public list", async () => {
    const app = await getApp();
    const admin = await createUserWithCapabilities([CAPABILITIES.SPONSORS_MANAGE]);
    const enterprise = await pool.query(
      `INSERT INTO enterprises (name) VALUES ('Sample Company') RETURNING id`,
    );
    const created = await app.inject({
      method: "POST",
      url: "/api/challenges",
      headers: asUser(admin),
      payload: { enterpriseId: enterprise.rows[0].id, observations: "Private note" },
    });
    expect(created.statusCode).toBe(201);
    expect(created.json().observations).toBe("Private note");

    await app.inject({
      method: "POST",
      url: `/api/challenges/${created.json().id}/publish`,
      headers: asUser(admin),
      payload: {},
    });
    const list = await app.inject({
      method: "GET",
      url: "/api/challenges",
      headers: asUser(admin),
    });
    expect(list.json().challenges[0]).toMatchObject({ enterprise_id: enterprise.rows[0].id });
    const open = await app.inject({ method: "GET", url: "/api/public/challenges" });
    expect(open.json().items).toHaveLength(1);
    expect(open.body).not.toContain("Private note");
  });

  it("keep both notes when two edits of different fields race", async () => {
    const { id, patch } = await setup();

    const results = await Promise.all([
      patch({ observations: "First" }),
      patch({ prizeObservations: "Second" }),
    ]);

    expect(results.map((res) => res.statusCode)).toEqual([200, 200]);
    const { rows } = await pool.query(
      `SELECT observations, prize_observations FROM challenges WHERE id = $1`,
      [id],
    );
    expect(rows[0]).toEqual({ observations: "First", prize_observations: "Second" });
  });
});
