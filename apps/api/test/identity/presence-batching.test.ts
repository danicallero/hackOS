import "./env.js";
import { describe, expect, it, vi } from "vitest";
import { createUser, useTestApp } from "../helpers.js";

const getApp = useTestApp();

describe("presence at account removal (H54)", () => {
  it("calculates each edition with a fixed number of queries", async () => {
    await getApp();
    const { pool } = await import("../../src/db/pool.js");
    const { guaranteedMinutesAtRemoval, guaranteedMinutesPerEdition } = await import(
      "../../src/modules/account-removal/scrub.js"
    );
    const user = await createUser();
    await pool.query(
      `INSERT INTO editions (event_key, name, status) VALUES ('old-presence', 'Old', 'active')`,
    );
    await pool.query(
      `INSERT INTO time_logs (user_id, kind, scanned_at, event_key)
       VALUES ($1, 'in', now() - interval '3 hours', current_edition()),
              ($1, 'out', now() - interval '2 hours', current_edition()),
              ($1, 'in', now() - interval '5 hours', 'old-presence'),
              ($1, 'out', now() - interval '4 hours', 'old-presence')`,
      [user],
    );
    const client = await pool.connect();
    try {
      const spy = vi.spyOn(client, "query");
      const perEdition = await guaranteedMinutesPerEdition(client, user);
      expect(spy).toHaveBeenCalledTimes(3);
      spy.mockRestore();
      expect(perEdition).toHaveLength(2);
      for (const entry of perEdition) {
        expect(entry.minutes).toBe(await guaranteedMinutesAtRemoval(client, user, entry.eventKey));
      }
    } finally {
      client.release();
    }
  });

  it.each([
    "requester_id",
    "claimed_by",
  ])("keeps the hours a solved help request confirmed, by %s (H24, H66)", async (column) => {
    await getApp();
    const { pool } = await import("../../src/db/pool.js");
    const { guaranteedMinutesAtRemoval, guaranteedMinutesPerEdition } = await import(
      "../../src/modules/account-removal/scrub.js"
    );
    const { userHours } = await import("../../src/modules/logistics/presence.js");
    const user = await createUser();
    await pool.query(
      `INSERT INTO time_logs (user_id, kind, scanned_at) VALUES ($1, 'in', now() - interval '24 hours')`,
      [user],
    );
    await pool.query(
      `INSERT INTO help_requests (${column}, description, location, routing, status, resolved_at)
       VALUES ($1, 'Sample', 'Hall', 'none', 'resolved', now() - interval '21 hours')`,
      [user],
    );
    const shown = await userHours(user, { actorId: null, verifiedOnly: true });
    const client = await pool.connect();
    try {
      const minutes = await guaranteedMinutesAtRemoval(client, user);
      expect(minutes).toBe(180);
      expect(minutes).toBe(shown.hours * 60);
      expect((await guaranteedMinutesPerEdition(client, user)).map((e) => e.minutes)).toEqual([
        180,
      ]);
    } finally {
      client.release();
    }
  });
});
