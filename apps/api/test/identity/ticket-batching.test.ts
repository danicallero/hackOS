import "./env.js";
import { describe, expect, it, vi } from "vitest";
import { assignRole, createRole, createUser, useTestApp } from "../helpers.js";

const getApp = useTestApp();

describe("role ticket reconciliation (H8, H28)", () => {
  it("reconciles multiple holders with bounded queries and preserves existing tickets", async () => {
    await getApp();
    const { pool, withTransaction } = await import("../../src/db/pool.js");
    const { reconcileTicketAccessMany } = await import("../../src/modules/logistics/tickets.js");
    const [entitled, entitledWithTicket, revoked] = await Promise.all([
      createUser(),
      createUser(),
      createUser(),
    ]);
    const role = await createRole([], { eventAccess: true });
    await assignRole(entitled, role);
    await assignRole(entitledWithTicket, role);
    await pool.query(`INSERT INTO tickets (user_id, token) VALUES ($1, 'existing-token')`, [
      entitledWithTicket,
    ]);
    const { rows } = await pool.query(
      `INSERT INTO wallet_passes (user_id, purpose, platform, serial_number, authentication_token)
       VALUES ($1, 'ticket', 'apple', 'batch-ticket', 'token'),
              ($1, 'badge', 'apple', 'batch-badge', 'token') RETURNING id, purpose`,
      [revoked],
    );
    const ticketPass = rows.find((row) => row.purpose === "ticket").id;
    await withTransaction(async (client) => {
      const spy = vi.spyOn(client, "query");
      try {
        expect(
          await reconcileTicketAccessMany(client, [revoked, entitledWithTicket, entitled]),
        ).toEqual([ticketPass]);
        expect(spy.mock.calls.length).toBeLessThanOrEqual(5);
      } finally {
        spy.mockRestore();
      }
    });
    const tickets = await pool.query(
      `SELECT user_id, token FROM tickets WHERE user_id = ANY($1::int[]) ORDER BY user_id`,
      [[entitled, entitledWithTicket, revoked]],
    );
    expect(tickets.rows).toHaveLength(2);
    expect(tickets.rows.find((row) => row.user_id === entitledWithTicket).token).toBe(
      "existing-token",
    );
    const passes = await pool.query(
      `SELECT purpose, status FROM wallet_passes WHERE user_id = $1 ORDER BY purpose`,
      [revoked],
    );
    expect(passes.rows).toEqual([
      { purpose: "badge", status: "active" },
      { purpose: "ticket", status: "voided" },
    ]);
  });
});
