import "./env.js";
import { CAPABILITIES } from "@hackos/shared/capabilities";
import { describe, expect, it } from "vitest";
import { pool } from "../../src/db/pool.js";
import { asUser, createUser, createUserWithCapabilities, useTestApp } from "../helpers.js";

/** H71/H73: the organisation's deadline for each sponsor planning page. */

const getApp = useTestApp();

async function companyWith(rep: number) {
  const { rows } = await pool.query(`INSERT INTO enterprises (name) VALUES ($1) RETURNING id`, [
    `ent-${crypto.randomUUID()}`,
  ]);
  await pool.query(`INSERT INTO sponsors (enterprise_id, user_id) VALUES ($1, $2)`, [
    rows[0].id,
    rep,
  ]);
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
