import "./env.js";
import { beforeEach, describe, expect, it } from "vitest";
import { pool } from "../../src/db/pool.js";
import { assertFixtureRoomEnterpriseScope } from "../../src/lib/fixture-queue-scope.js";
import { createUser, truncateAll } from "../helpers.js";
import { createEnterpriseChallenges, createRoom, poolRoomToEnterprise } from "./fixtures.js";

async function markEnterpriseSynthetic(enterpriseId: number): Promise<void> {
  await pool.query(
    `UPDATE users SET is_test_account = true
      WHERE id IN (SELECT user_id FROM sponsors WHERE enterprise_id = $1)`,
    [enterpriseId],
  );
  await pool.query(
    `UPDATE challenges SET is_test_account = true
      WHERE author IN (SELECT id FROM sponsors WHERE enterprise_id = $1)`,
    [enterpriseId],
  );
}

async function operator(synthetic: boolean): Promise<number> {
  const id = await createUser();
  if (synthetic) await pool.query(`UPDATE users SET is_test_account = true WHERE id = $1`, [id]);
  return id;
}

async function outcome(run: () => Promise<unknown>) {
  try {
    await run();
    return "ok";
  } catch (err) {
    const e = err as { statusCode?: number; message?: string };
    return `${e.statusCode} ${e.message}`;
  }
}

describe("assertFixtureRoomEnterpriseScope (H46, H53)", () => {
  beforeEach(async () => {
    await truncateAll();
  });

  it("lets a bare room join an enterprise of the operator's own side", async () => {
    const room = await createRoom({ name: "Bare" });
    const real = await createEnterpriseChallenges(1);
    const synthetic = await createEnterpriseChallenges(1);
    await markEnterpriseSynthetic(synthetic.enterpriseId);

    expect(
      await outcome(async () =>
        assertFixtureRoomEnterpriseScope(pool, await operator(false), room, real.enterpriseId),
      ),
    ).toBe("ok");
    expect(
      await outcome(async () =>
        assertFixtureRoomEnterpriseScope(pool, await operator(true), room, synthetic.enterpriseId),
      ),
    ).toBe("ok");
  });

  it("hides the other side from a real operator and forbids it to a synthetic one", async () => {
    const room = await createRoom({ name: "Bare" });
    const real = await createEnterpriseChallenges(1);
    const synthetic = await createEnterpriseChallenges(1);
    await markEnterpriseSynthetic(synthetic.enterpriseId);

    expect(
      await outcome(async () =>
        assertFixtureRoomEnterpriseScope(pool, await operator(false), room, synthetic.enterpriseId),
      ),
    ).toBe("404 Enterprise not found");
    expect(
      await outcome(async () =>
        assertFixtureRoomEnterpriseScope(pool, await operator(true), room, real.enterpriseId),
      ),
    ).toBe("403 Synthetic operators may only access synthetic enterprise data.");
  });

  it("keeps a room already pooled to one side from moving to the other", async () => {
    const room = await createRoom({ name: "Pooled" });
    const real = await createEnterpriseChallenges(1);
    const synthetic = await createEnterpriseChallenges(1);
    await markEnterpriseSynthetic(synthetic.enterpriseId);
    await poolRoomToEnterprise(room, synthetic.enterpriseId);

    expect(
      await outcome(async () =>
        assertFixtureRoomEnterpriseScope(pool, await operator(false), room, real.enterpriseId),
      ),
    ).toBe("404 Room not found");
    expect(
      await outcome(async () =>
        assertFixtureRoomEnterpriseScope(pool, await operator(true), room, real.enterpriseId),
      ),
    ).toBe("403 Synthetic operators may only access synthetic enterprise data.");
    expect(
      await outcome(async () =>
        assertFixtureRoomEnterpriseScope(pool, await operator(true), room, synthetic.enterpriseId),
      ),
    ).toBe("ok");
  });

  it("rejects unknown rooms and enterprises and mixed enterprise graphs", async () => {
    const room = await createRoom({ name: "Bare" });
    const mixed = await createEnterpriseChallenges(1);
    await pool.query(
      `UPDATE users SET is_test_account = true
        WHERE id IN (SELECT user_id FROM sponsors WHERE enterprise_id = $1)`,
      [mixed.enterpriseId],
    );
    const actor = await operator(false);

    expect(await outcome(() => assertFixtureRoomEnterpriseScope(pool, actor, 999_999, 1))).toBe(
      "404 Room not found",
    );
    expect(await outcome(() => assertFixtureRoomEnterpriseScope(pool, actor, room, 999_999))).toBe(
      "404 Enterprise not found",
    );
    expect(
      await outcome(() => assertFixtureRoomEnterpriseScope(pool, actor, room, mixed.enterpriseId)),
    ).toBe("409 Fixture markers must match across an enterprise graph");
  });
});
