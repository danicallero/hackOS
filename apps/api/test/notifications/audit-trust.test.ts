import { describe, expect, it } from "vitest";
import { pool } from "../../src/db/pool.js";
import { audit, auditMany } from "../../src/lib/audit.js";
import { runWithRequestContext } from "../../src/runtime/request-context.js";
import { ageAuditEntry, createUser, useTestApp } from "../helpers.js";

const getApp = useTestApp();

const read = async () => (await pool.query("SELECT * FROM audit_log ORDER BY id")).rows;

async function writeEntry(actorId: number) {
  await audit(pool, {
    actorId,
    entityType: "role",
    entityId: 2,
    action: "update",
    before: { name: "Organizer" },
    after: { name: "Staff" },
    ip: "10.0.0.1",
  });
  const [row] = await read();
  return row.id as number;
}

describe("the log stays as it was written (H53)", () => {
  it("refuses to change what an entry says or who did it", async () => {
    await getApp();
    const id = await writeEntry(await createUser());
    const other = await createUser();
    for (const change of [
      "action = 'create'",
      "entity_id = '3'",
      "before = '{}'::jsonb",
      "reason = 'x'",
      "created_at = now() - interval '1 day'",
      `actor_id = ${other}`,
      "ip = '10.0.0.2'",
    ])
      await expect(pool.query(`UPDATE audit_log SET ${change} WHERE id = ${id}`)).rejects.toThrow(
        "cannot be changed",
      );
  });

  it("lets the saves of one edit join only while it is recent", async () => {
    await getApp();
    const id = await writeEntry(await createUser());
    const join = () =>
      pool.query("UPDATE audit_log SET after = $2, last_edited_at = now() WHERE id = $1", [
        id,
        { name: "Crew" },
      ]);
    await join();
    await ageAuditEntry(id, "36 minutes");
    await expect(
      pool.query("UPDATE audit_log SET after = '{}'::jsonb WHERE id = $1", [id]),
    ).rejects.toThrow("cannot be changed");
    // Clearing who and from where is always allowed.
    await pool.query("UPDATE audit_log SET actor_id = NULL, ip = NULL WHERE id = $1", [id]);
  });

  it("only deletes entries while an account is being removed", async () => {
    await getApp();
    const actor = await createUser();
    const id = await writeEntry(actor);
    const remove = () => pool.query("DELETE FROM audit_log WHERE id = $1", [id]);
    await expect(remove()).rejects.toThrow("cannot be deleted");
    await pool.query("UPDATE users SET account_state = 'removal_pending' WHERE id = $1", [actor]);
    await remove();
    expect(await read()).toEqual([]);
  });
});

describe("what gets an entry (H53)", () => {
  it("writes none for a save that changes nothing", async () => {
    await getApp();
    const actorId = await createUser();
    const same = {
      actorId,
      entityType: "role",
      entityId: 2,
      action: "update",
      before: { name: "A", notes: "one" },
      after: { notes: "one", name: "A" },
    } as const;
    await audit(pool, same);
    await auditMany(pool, [same]);
    expect(await read()).toEqual([]);
    // Private content is compared before it is hidden, and a reason is worth keeping.
    await audit(pool, { ...same, after: { name: "A", notes: "two" } });
    await audit(pool, { ...same, reason: "Checked again" });
    expect(await read()).toHaveLength(2);
  });

  it("tells the app from the web", async () => {
    await getApp();
    const actorId = await createUser();
    const from = (userAgent: string, source?: string) =>
      runWithRequestContext({ userAgent }, () =>
        audit(pool, { actorId, entityType: "badge", entityId: actorId, action: "rotate", source }),
      );
    await from("hackOS/42 (iPhone 15 Pro; iOS 18.1)", "admin");
    await from("Mozilla/5.0 (Macintosh) Safari/605", "admin");
    await from("Mozilla/5.0 (Macintosh) Safari/605");
    await from("okhttp/4.12", "email_link");
    expect((await read()).map((row) => row.source)).toEqual(["app", "admin", "web", "email_link"]);
  });
});
