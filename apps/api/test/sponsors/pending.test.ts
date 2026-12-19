import "./env.js";
import { CAPABILITIES } from "@hackos/shared/capabilities";
import { describe, expect, it } from "vitest";
import { pool } from "../../src/db/pool.js";
import { asUser, createUser, createUserWithCapabilities, useTestApp } from "../helpers.js";

/** H73/H74: what a company still has to do, and who last changed each of its records. */

const getApp = useTestApp();

async function companyWith(...reps: number[]) {
  const { rows } = await pool.query(`INSERT INTO enterprises (name) VALUES ($1) RETURNING id`, [
    `ent-${crypto.randomUUID()}`,
  ]);
  const enterpriseId = Number(rows[0].id);
  const sponsors = [];
  for (const rep of reps) {
    const sponsor = await pool.query(
      `INSERT INTO sponsors (enterprise_id, user_id) VALUES ($1, $2) RETURNING id`,
      [enterpriseId, rep],
    );
    sponsors.push(Number(sponsor.rows[0].id));
  }
  return { enterpriseId, sponsorId: sponsors[0] as number };
}

describe("sponsor page deadlines (H71, H73)", () => {
  it("are set and cleared by sponsor managers, audited, and read by representatives", async () => {
    const app = await getApp();
    const admin = await createUserWithCapabilities([CAPABILITIES.SPONSORS_MANAGE]);
    const rep = await createUser();
    await companyWith(rep);

    const set = await app.inject({
      method: "PUT",
      url: "/api/sponsor-pages/merch",
      headers: asUser(admin),
      payload: { dueDate: "2027-02-15" },
    });
    expect(set.statusCode).toBe(200);
    expect(set.json()).toMatchObject({ dueDate: "2027-02-15", shared: false });

    const read = await app.inject({
      method: "GET",
      url: "/api/sponsor-pages/merch",
      headers: asUser(rep),
    });
    expect(read.json()).toMatchObject({ dueDate: "2027-02-15" });

    // Changing another field keeps the deadline.
    await app.inject({
      method: "PUT",
      url: "/api/sponsor-pages/merch",
      headers: asUser(admin),
      payload: { shared: true },
    });
    const cleared = await app.inject({
      method: "PUT",
      url: "/api/sponsor-pages/merch",
      headers: asUser(admin),
      payload: { dueDate: null },
    });
    expect(cleared.json()).toMatchObject({ dueDate: null, shared: true });

    const audit = await pool.query(
      `SELECT before, after, changed_fields FROM audit_log
        WHERE entity_type = 'sponsor_page_instructions' AND entity_id = 'merch' ORDER BY id`,
    );
    expect(
      audit.rows.map((row) => [row.before.dueDate, row.after.dueDate, row.changed_fields]),
    ).toEqual([
      [null, "2027-02-15", ["dueDate"]],
      ["2027-02-15", "2027-02-15", ["shared"]],
      ["2027-02-15", null, ["dueDate"]],
    ]);
  });

  it("reject representatives and days that are not dates", async () => {
    const app = await getApp();
    const admin = await createUserWithCapabilities([CAPABILITIES.SPONSORS_MANAGE]);
    const rep = await createUser();
    await companyWith(rep);

    const byRep = await app.inject({
      method: "PUT",
      url: "/api/sponsor-pages/challenges",
      headers: asUser(rep),
      payload: { dueDate: "2027-02-01" },
    });
    expect(byRep.statusCode).toBe(403);
    const invalid = await app.inject({
      method: "PUT",
      url: "/api/sponsor-pages/challenges",
      headers: asUser(admin),
      payload: { dueDate: "1 February" },
    });
    expect(invalid.statusCode).toBe(400);
    const { rowCount } = await pool.query(
      `SELECT 1 FROM sponsor_page_instructions WHERE due_on IS NOT NULL`,
    );
    expect(rowCount).toBe(0);
  });
});

describe("company record changes (H73, H74)", () => {
  it("name who last changed each challenge, activity and the merchandising", async () => {
    const app = await getApp();
    const pablo = await createUser({ name: "Pablo" });
    const marta = await createUser({ name: "Marta" });
    const { enterpriseId, sponsorId } = await companyWith(pablo, marta);
    const challenge = await pool.query(
      `INSERT INTO challenges (author, title) VALUES ($1, 'Orbit') RETURNING id`,
      [sponsorId],
    );
    const challengeId = Number(challenge.rows[0].id);
    for (const [user, observations] of [
      [pablo, "First"],
      [marta, "Second"],
    ] as const) {
      const res = await app.inject({
        method: "PATCH",
        url: `/api/challenges/${challengeId}`,
        headers: asUser(user),
        payload: { observations },
      });
      expect(res.statusCode).toBe(200);
    }
    const merch = await app.inject({
      method: "POST",
      url: `/api/enterprises/${enterpriseId}/merch`,
      headers: asUser(pablo),
      payload: { location: "stand", item: "Stickers", observations: "" },
    });
    expect(merch.statusCode).toBe(201);
    const activity = await pool.query(
      `INSERT INTO sponsor_activities (enterprise_id, title) VALUES ($1, 'Talk') RETURNING id`,
      [enterpriseId],
    );
    const activityId = Number(activity.rows[0].id);
    await pool.query(
      `INSERT INTO sponsor_activity_versions (activity_id, editor_id, action, snapshot)
       VALUES ($1, $2, 'create', '{}'), ($1, $3, 'edit', '{}')`,
      [activityId, pablo, marta],
    );

    const res = await app.inject({
      method: "GET",
      url: `/api/enterprises/${enterpriseId}/changes`,
      headers: asUser(pablo),
    });

    expect(res.statusCode).toBe(200);
    expect(res.json()).toEqual({
      challenges: [
        { id: challengeId, at: expect.any(String), editor: { id: marta, name: "Marta" } },
      ],
      activities: [
        { id: activityId, at: expect.any(String), editor: { id: marta, name: "Marta" } },
      ],
      merch: { at: expect.any(String), editor: { id: pablo, name: "Pablo" } },
    });
  });

  it("stop naming an erased editor and stay closed to other companies", async () => {
    const app = await getApp();
    const rep = await createUser({ name: "Gone" });
    const stranger = await createUser();
    const admin = await createUserWithCapabilities([CAPABILITIES.SPONSORS_MANAGE]);
    const { enterpriseId } = await companyWith(rep);
    await companyWith(stranger);
    await app.inject({
      method: "POST",
      url: `/api/enterprises/${enterpriseId}/merch`,
      headers: asUser(rep),
      payload: { location: "totebag", item: "Pens", observations: "" },
    });
    await pool.query(`UPDATE users SET anonymized_at = now() WHERE id = $1`, [rep]);

    const forStranger = await app.inject({
      method: "GET",
      url: `/api/enterprises/${enterpriseId}/changes`,
      headers: asUser(stranger),
    });
    expect(forStranger.statusCode).toBe(403);
    const forAdmin = await app.inject({
      method: "GET",
      url: `/api/enterprises/${enterpriseId}/changes`,
      headers: asUser(admin),
    });
    expect(forAdmin.statusCode).toBe(200);
    expect(forAdmin.json()).toEqual({
      challenges: [],
      activities: [],
      merch: { at: expect.any(String), editor: null },
    });
  });
});
