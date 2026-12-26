import "./env.js";
import { describe, expect, it } from "vitest";
import { createUser, useTestApp } from "../helpers.js";

const getApp = useTestApp();

describe("purgeReviewFixtureAccount", () => {
  it("removes a synthetic account and refuses a real one", async () => {
    await getApp();
    const { pool, withTransaction } = await import("../../src/db/pool.js");
    const { purgeReviewFixtureAccount } = await import(
      "../../src/modules/account-removal/removal.js"
    );
    const synthetic = await createUser();
    const real = await createUser();
    await pool.query(`UPDATE users SET is_test_account = true WHERE id = $1`, [synthetic]);

    await expect(
      withTransaction((client) => purgeReviewFixtureAccount(client, real)),
    ).rejects.toMatchObject({ details: { code: "review_fixture_required" } });
    expect((await pool.query(`SELECT 1 FROM users WHERE id = $1`, [real])).rowCount).toBe(1);

    await withTransaction((client) => purgeReviewFixtureAccount(client, synthetic));
    expect((await pool.query(`SELECT 1 FROM users WHERE id = $1`, [synthetic])).rowCount).toBe(0);
  });
});
