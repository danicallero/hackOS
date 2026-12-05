import { describe, expect, it } from "vitest";
import { pool, withTransaction } from "../../src/db/pool.js";
import { createUser, useTestApp } from "../helpers.js";

useTestApp();

async function insertPass(
  userId: number,
  opts: { purpose: "badge" | "ticket"; platform?: string; tag: string; status?: string },
  eventKey?: string,
): Promise<number> {
  const serial = `s-${Math.random().toString(36).slice(2)}`;
  const { rows } = await pool.query<{ id: number }>(
    `INSERT INTO wallet_passes
       (user_id, purpose, platform, serial_number, authentication_token, update_tag, status, event_key)
     VALUES ($1, $2, $3, $4, 'token', $5, $6, COALESCE($7, current_edition())) RETURNING id`,
    [
      userId,
      opts.purpose,
      opts.platform ?? "apple",
      serial,
      opts.tag,
      opts.status ?? "active",
      eventKey ?? null,
    ],
  );
  return rows[0]?.id as number;
}

const tagOf = async (id: number) =>
  BigInt(
    (
      await pool.query<{ update_tag: string }>(
        `SELECT update_tag FROM wallet_passes WHERE id = $1`,
        [id],
      )
    ).rows[0]?.update_tag ?? "0",
  );

describe("voiding wallet passes (H28)", () => {
  it("moves the tag past every Apple device cursor and the pass's own tag", async () => {
    const { voidBadgePasses } = await import("../../src/modules/logistics/wallet-passes.js");
    const user = await createUser();
    const other = await createUser();
    const farFuture = String(Date.now() + 10 * 60_000);
    const cursorPass = await insertPass(other, { purpose: "badge", tag: farFuture });
    const own = await insertPass(user, { purpose: "badge", tag: `${Date.now() + 5 * 60_000}.5` });

    const voided = await withTransaction((client) => voidBadgePasses(client, user));

    expect(voided).toEqual([own]);
    expect(await tagOf(own)).toBeGreaterThan(await tagOf(cursorPass));
    expect(await tagOf(own)).toBeGreaterThanOrEqual(BigInt(Date.now() + 5 * 60_000) + 1000n);
    const row = await pool.query(`SELECT status FROM wallet_passes WHERE id = $1`, [own]);
    expect(row.rows[0].status).toBe("voided");
  });

  it("leaves other purposes, users, editions and voided passes alone", async () => {
    const { voidBadgePasses, voidTicketPasses } = await import(
      "../../src/modules/logistics/wallet-passes.js"
    );
    await pool.query(
      `INSERT INTO editions (event_key, name, status) VALUES ('past', 'P', 'active')`,
    );
    const user = await createUser();
    const other = await createUser();
    const tag = "1000";
    const badge = await insertPass(user, { purpose: "badge", tag });
    const ticket = await insertPass(user, { purpose: "ticket", tag });
    const alreadyVoided = await insertPass(user, { purpose: "badge", tag, status: "voided" });
    const pastEdition = await insertPass(user, { purpose: "badge", tag }, "past");
    const otherUser = await insertPass(other, { purpose: "badge", tag });

    expect(await withTransaction((client) => voidBadgePasses(client, user))).toEqual([badge]);

    for (const id of [ticket, alreadyVoided, pastEdition, otherUser]) {
      expect(await tagOf(id)).toBe(1000n);
    }
    const statuses = await pool.query(`SELECT id, status FROM wallet_passes WHERE id = ANY($1)`, [
      [ticket, pastEdition, otherUser],
    ]);
    expect(statuses.rows.every((r) => r.status === "active")).toBe(true);
    expect(await withTransaction((client) => voidTicketPasses(client, user))).toEqual([ticket]);
  });
});
