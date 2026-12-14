import "./env.js";
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { pool } from "../../src/db/pool.js";
import { createUser, truncateAll } from "../helpers.js";

/**
 * H24/H54. hoursWithBreakdown feeds the presence CSV export: per-person hours
 * plus every certainty window, scoped to the caller's account partition.
 */

const H = 3_600_000;
const base = Date.UTC(2026, 6, 4, 8, 0, 0);

beforeEach(async () => {
  await truncateAll();
});
afterAll(async () => {
  const { stopQueues } = await import("../../src/lib/queues.js");
  const { closeValkey } = await import("../../src/lib/valkey.js");
  await stopQueues();
  await closeValkey();
  await pool.end();
});

async function door(userId: number, kind: "in" | "out", hour: number) {
  await pool.query(`INSERT INTO time_logs (user_id, kind, scanned_at) VALUES ($1, $2, $3)`, [
    userId,
    kind,
    new Date(base + hour * H),
  ]);
}

async function breakdown(
  userIds: number[] | undefined,
  opts: { actorId: number | null; cutoff?: number },
) {
  const { hoursWithBreakdown } = await import("../../src/modules/logistics/presence.js");
  return hoursWithBreakdown(userIds, { cutoff: base + 20 * H, ...opts });
}

describe("hoursWithBreakdown (H24)", () => {
  it("returns hours, identity and every window ordered by user", async () => {
    const second = await createUser({ name: "Zed" });
    const first = await createUser({ name: "Ada" });
    await pool.query(`UPDATE users SET dni = '12345678Z' WHERE id = $1`, [first]);
    await door(first, "in", 0);
    await door(first, "out", 3);
    await door(second, "in", 0);

    const people = await breakdown(undefined, { actorId: null, cutoff: base + 20 * H });
    const ordered = [first, second].sort((a, b) => a - b);
    expect(people.map((p) => p.userId)).toEqual(ordered);
    const ada = people.find((p) => p.userId === first)!;
    expect(ada).toMatchObject({ name: "Ada", dni: "12345678Z", hours: 3 });
    expect(ada.intervals).toEqual([
      {
        activity: null,
        start: new Date(base).toISOString(),
        end: new Date(base + 3 * H).toISOString(),
        confirmed: true,
        expired: false,
        contributedHours: 3,
      },
    ]);
    // Twenty hours on, the unconfirmed entry has lapsed: shown, worth nothing.
    const zed = people.find((p) => p.userId === second)!;
    expect(zed).toMatchObject({ name: "Zed", hours: 0 });
    expect(zed.intervals).toEqual([
      {
        activity: null,
        start: new Date(base).toISOString(),
        end: new Date(base + 12 * H).toISOString(),
        confirmed: false,
        expired: true,
        contributedHours: 0,
      },
    ]);
  });

  it("reads the cutoff: a still-open entry counts up to it", async () => {
    const uid = await createUser();
    await door(uid, "in", 0);
    const [person] = await breakdown(undefined, { actorId: null, cutoff: base + 2 * H });
    expect(person).toMatchObject({ hours: 2 });
    expect(person!.intervals).toMatchObject([
      { confirmed: false, expired: false, contributedHours: 2 },
    ]);
  });

  it("limits the result to the requested users and returns nothing for none", async () => {
    const wanted = await createUser();
    const other = await createUser();
    await door(wanted, "in", 0);
    await door(other, "in", 0);
    expect((await breakdown([wanted], { actorId: null })).map((p) => p.userId)).toEqual([wanted]);
    expect(await breakdown([], { actorId: null })).toEqual([]);
    expect(await breakdown(undefined, { actorId: null }).then((r) => r.length)).toBe(2);
  });

  it("leaves out pending-removal, anonymized and (for real callers) test accounts", async () => {
    const active = await createUser();
    const pendingRemoval = await createUser();
    const anonymized = await createUser();
    const fixture = await createUser();
    for (const id of [active, pendingRemoval, anonymized, fixture]) await door(id, "in", 0);
    await pool.query(`UPDATE users SET account_state = 'removal_pending' WHERE id = $1`, [
      pendingRemoval,
    ]);
    await pool.query(`UPDATE users SET anonymized_at = now() WHERE id = $1`, [anonymized]);
    await pool.query(`UPDATE users SET is_test_account = true WHERE id = $1`, [fixture]);

    const real = await breakdown(undefined, { actorId: null });
    expect(real.map((p) => p.userId)).toEqual([active]);

    const operator = await createUser();
    await pool.query(`UPDATE users SET is_test_account = true WHERE id = $1`, [operator]);
    const synthetic = await breakdown(undefined, { actorId: operator });
    expect(synthetic.map((p) => p.userId)).toEqual([fixture]);
  });
});
