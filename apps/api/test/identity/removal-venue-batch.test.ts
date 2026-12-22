import "./env.js";
import { describe, expect, it, vi } from "vitest";
import { createUser, useTestApp } from "../helpers.js";

useTestApp();

describe("removal venue state batches (H24, H54)", () => {
  it("keeps independent closed, recent and expired states with a bounded query count", async () => {
    const { pool } = await import("../../src/db/pool.js");
    const { removalVenueStates } = await import("../../src/modules/account-removal/eligibility.js");
    const closed = await createUser();
    const recent = await createUser();
    const expired = await createUser();
    await pool.query(
      `INSERT INTO time_logs (user_id, kind, scanned_at) VALUES
         ($1, 'in', now() - interval '3 hours'), ($1, 'out', now() - interval '2 hours'),
         ($2, 'in', now() - interval '1 hour'), ($3, 'in', now() - interval '2 days')`,
      [closed, recent, expired],
    );
    const querySpy = vi.spyOn(pool, "query");
    try {
      const states = await removalVenueStates(pool, [closed, recent, expired]);
      expect(states.get(closed)).toEqual({ open: false, requiresExit: false, expired: false });
      expect(states.get(recent)).toEqual({ open: true, requiresExit: true, expired: false });
      expect(states.get(expired)).toEqual({ open: true, requiresExit: false, expired: true });
      expect(querySpy).toHaveBeenCalledTimes(3);
    } finally {
      querySpy.mockRestore();
    }
  });
});
