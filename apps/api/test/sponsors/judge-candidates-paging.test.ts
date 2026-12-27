import "./env.js";
import { CAPABILITIES } from "@hackos/shared/capabilities";
import { describe, expect, it } from "vitest";
import { pool } from "../../src/db/pool.js";
import { asUser, createUser, createUserWithCapabilities, useTestApp } from "../helpers.js";

const getApp = useTestApp();

async function enterpriseWithManager() {
  const enterprise = await pool.query(
    `INSERT INTO enterprises (name) VALUES ('PagingCo') RETURNING id`,
  );
  const manager = await createUserWithCapabilities([CAPABILITIES.SPONSORS_MANAGE]);
  return { enterpriseId: Number(enterprise.rows[0].id), manager };
}

describe("judge candidates opt-in paging (H46)", () => {
  it("keeps the unpaged shape and pages every account without overlap", async () => {
    const a = await getApp();
    const { enterpriseId, manager } = await enterpriseWithManager();
    for (let i = 0; i < 6; i++) await createUser({ name: "Same" });
    const get = (query = "") =>
      a.inject({
        method: "GET",
        url: `/api/enterprises/${enterpriseId}/judge-candidates${query}`,
        headers: asUser(manager),
      });
    const unpaged = await get();
    expect(unpaged.statusCode, unpaged.body).toBe(200);
    expect(Object.keys(unpaged.json())).toEqual(["users"]);
    const everyone = unpaged.json().users.map((u: { id: number }) => u.id);
    expect(everyone).toHaveLength(7);

    const seen: number[] = [];
    for (const offset of [0, 3, 6]) {
      const page = await get(`?limit=3&offset=${offset}`);
      expect(page.json().total).toBe(7);
      seen.push(...page.json().users.map((u: { id: number }) => u.id));
    }
    expect(seen).toEqual(everyone);
  });

  it("filters by name or email before paging, ignoring accents", async () => {
    const a = await getApp();
    const { enterpriseId, manager } = await enterpriseWithManager();
    await createUser({ name: "José Ríos" });
    await createUser({ name: "Jose Rios Segundo" });
    const res = await a.inject({
      method: "GET",
      url: `/api/enterprises/${enterpriseId}/judge-candidates?q=jose%20rios&limit=1&offset=1`,
      headers: asUser(manager),
    });
    expect(res.statusCode, res.body).toBe(200);
    expect(res.json().total).toBe(2);
    expect(res.json().users).toHaveLength(1);
  });
});
