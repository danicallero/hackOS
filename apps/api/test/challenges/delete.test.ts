import "./env.js";
import { CAPABILITIES } from "@hackos/shared/capabilities";
import { describe, expect, it } from "vitest";
import { pool } from "../../src/db/pool.js";
import { asUser, createUser, createUserWithCapabilities, useTestApp } from "../helpers.js";
import { createEntrant, createOwnedChallenge, groupOf } from "./fixtures.js";

/** H44 */

const getApp = useTestApp();

async function seedRoom(name: string): Promise<number> {
  const { rows } = await pool.query(`INSERT INTO rooms (name) VALUES ($1) RETURNING id`, [name]);
  return Number(rows[0].id);
}

async function enterpriseOf(challengeId: number): Promise<number> {
  const { rows } = await pool.query(
    `SELECT s.enterprise_id FROM challenges c JOIN sponsors s ON s.id = c.author WHERE c.id = $1`,
    [challengeId],
  );
  return Number(rows[0].enterprise_id);
}

describe("challenge delete (H44)", () => {
  it("deletes an unused challenge and audits it", async () => {
    const server = await getApp();
    const admin = await createUserWithCapabilities([CAPABILITIES.SPONSORS_MANAGE]);
    const challengeId = await createOwnedChallenge(await createUser(), "Deletable Challenge");

    const res = await server.inject({
      method: "DELETE",
      url: `/api/challenges/${challengeId}`,
      headers: asUser(admin),
    });
    expect(res.statusCode).toBe(204);

    const { rows } = await pool.query(`SELECT 1 FROM challenges WHERE id = $1`, [challengeId]);
    expect(rows).toHaveLength(0);

    const audit = await pool.query(
      `SELECT action FROM audit_log WHERE entity_type = 'challenge' AND entity_id = $1`,
      [challengeId],
    );
    expect(audit.rows.map((r) => r.action)).toContain("deleted");
  });

  it("removes the judging queue of a deleted challenge from the queue list (H46)", async () => {
    const server = await getApp();
    const admin = await createUserWithCapabilities([
      CAPABILITIES.SPONSORS_MANAGE,
      CAPABILITIES.QUEUE_ADMIN,
    ]);
    const challengeId = await createOwnedChallenge(await createUser(), "Deletable Challenge");
    const keptId = await createOwnedChallenge(await createUser(), "Kept Challenge");
    const groupId = await groupOf(challengeId);
    const keptGroupId = await groupOf(keptId);

    const res = await server.inject({
      method: "DELETE",
      url: `/api/challenges/${challengeId}`,
      headers: asUser(admin),
    });
    expect(res.statusCode).toBe(204);

    const list = await server.inject({
      method: "GET",
      url: "/api/queue/groups",
      headers: asUser(admin),
    });
    expect(list.json().groups.map((group: { id: number }) => group.id)).toEqual([keptGroupId]);

    const queue = await server.inject({
      method: "GET",
      url: `/api/queue/groups/${groupId}/queue`,
      headers: asUser(admin),
    });
    expect(queue.statusCode).toBe(404);
  });

  it("drops a shared queue only when its last challenge goes, even concurrently (H46)", async () => {
    const server = await getApp();
    const admin = await createUserWithCapabilities([CAPABILITIES.SPONSORS_MANAGE]);
    const ids: number[] = [];
    ids.push(await createOwnedChallenge(await createUser(), "Shared 1"));
    for (const title of ["Shared 2", "Shared 3"]) {
      const { rows } = await pool.query(
        `INSERT INTO challenges (author, title)
         SELECT author, $2 FROM challenges WHERE id = $1 RETURNING id`,
        [ids[0], title],
      );
      ids.push(Number(rows[0].id));
    }
    const merged = await server.inject({
      method: "POST",
      url: `/api/enterprises/${await enterpriseOf(ids[0]!)}/queue-groups/merge`,
      headers: asUser(admin),
      payload: { challengeIds: ids, displayName: "Shared" },
    });
    expect(merged.statusCode).toBe(201);
    const groupId = await groupOf(ids[0]!);
    const remove = (id: number) =>
      server.inject({
        method: "DELETE",
        url: `/api/challenges/${id}`,
        headers: asUser(admin),
      });
    const groupCount = async () =>
      (await pool.query(`SELECT 1 FROM queue_groups WHERE id = $1`, [groupId])).rowCount;

    expect((await remove(ids[0]!)).statusCode).toBe(204);
    expect(await groupCount()).toBe(1);

    const results = await Promise.all([remove(ids[1]!), remove(ids[2]!)]);
    expect(results.map((res) => res.statusCode)).toEqual([204, 204]);
    expect(await groupCount()).toBe(0);
  });

  it("blocks delete when the challenge has queue entries", async () => {
    const server = await getApp();
    const admin = await createUserWithCapabilities([CAPABILITIES.SPONSORS_MANAGE]);
    const challengeId = await createOwnedChallenge(await createUser(), "Deletable Challenge");
    await createEntrant(challengeId, "Entrant Team");

    const res = await server.inject({
      method: "DELETE",
      url: `/api/challenges/${challengeId}`,
      headers: asUser(admin),
    });
    expect(res.statusCode).toBe(409);
    expect(res.json().error.details.hasQueueEntries).toBe(true);

    const { rows } = await pool.query(`SELECT 1 FROM challenges WHERE id = $1`, [challengeId]);
    expect(rows).toHaveLength(1);
  });

  it("blocks delete when the challenge has a recorded winner", async () => {
    const server = await getApp();
    const admin = await createUserWithCapabilities([CAPABILITIES.SPONSORS_MANAGE]);
    const challengeId = await createOwnedChallenge(await createUser(), "Deletable Challenge");
    const repoId = await createEntrant(challengeId, "Winning Team");
    await pool.query(
      `INSERT INTO challenge_winners (challenge_id, rank, repo_id, set_by) VALUES ($1, 1, $2, $3)`,
      [challengeId, repoId, admin],
    );

    const res = await server.inject({
      method: "DELETE",
      url: `/api/challenges/${challengeId}`,
      headers: asUser(admin),
    });
    expect(res.statusCode).toBe(409);
    expect(res.json().error.details.hasWinners).toBe(true);
  });

  it("blocks delete when the challenge is assigned to a room", async () => {
    const server = await getApp();
    const admin = await createUserWithCapabilities([CAPABILITIES.SPONSORS_MANAGE]);
    const challengeId = await createOwnedChallenge(await createUser(), "Deletable Challenge");
    const roomId = await seedRoom("delete-test-room");
    await pool.query(
      `UPDATE rooms SET enterprise_id = $2, enterprise_assigned_at = now() WHERE id = $1`,
      [roomId, await enterpriseOf(challengeId)],
    );
    await pool.query(
      `UPDATE rooms SET queue_group_id = $2, queue_assigned_at = now() WHERE id = $1`,
      [roomId, await groupOf(challengeId)],
    );

    const res = await server.inject({
      method: "DELETE",
      url: `/api/challenges/${challengeId}`,
      headers: asUser(admin),
    });
    expect(res.statusCode).toBe(409);
    expect(res.json().error.details.assignedToRoom).toBe(true);
  });

  it("blocks delete while a certificate requires the challenge and names it (#1083)", async () => {
    const server = await getApp();
    const admin = await createUserWithCapabilities([CAPABILITIES.SPONSORS_MANAGE]);
    await pool.query(`UPDATE users SET language = 'gl' WHERE id = $1`, [admin]);
    const challengeId = await createOwnedChallenge(await createUser(), "Required Challenge");
    const { rows: types } = await pool.query(
      `UPDATE certificate_types SET demo_requirement = 'challenge', demo_challenge_id = $1
        WHERE legacy_variant = 'participation' RETURNING id, name_i18n->>'gl' AS name`,
      [challengeId],
    );
    const remove = () =>
      server.inject({
        method: "DELETE",
        url: `/api/challenges/${challengeId}`,
        headers: asUser(admin),
      });

    try {
      const refused = await remove();
      expect(refused.statusCode).toBe(409);
      expect(refused.json().error.details).toEqual({
        code: "challenge_required_by_certificate",
        challengeId,
        certificates: types[0].name,
      });
      expect(
        (await pool.query(`SELECT 1 FROM challenges WHERE id = $1`, [challengeId])).rowCount,
      ).toBe(1);
    } finally {
      await pool.query(
        `UPDATE certificate_types SET demo_requirement = 'none', demo_challenge_id = NULL WHERE id = $1`,
        [types[0].id],
      );
    }
    expect((await remove()).statusCode).toBe(204);
  });

  it("denies delete to a caller without challenge-management capability, including the owning sponsor rep", async () => {
    const server = await getApp();
    const owner = await createUser();
    const challengeId = await createOwnedChallenge(owner, "Deletable Challenge");

    const anonymous = await server.inject({
      method: "DELETE",
      url: `/api/challenges/${challengeId}`,
    });
    expect(anonymous.statusCode).toBe(401);

    const asOwner = await server.inject({
      method: "DELETE",
      url: `/api/challenges/${challengeId}`,
      headers: asUser(owner),
    });
    expect(asOwner.statusCode).toBe(403);

    const { rows } = await pool.query(`SELECT 1 FROM challenges WHERE id = $1`, [challengeId]);
    expect(rows).toHaveLength(1);
  });

  it("404s deleting a challenge that does not exist", async () => {
    const server = await getApp();
    const admin = await createUserWithCapabilities([CAPABILITIES.SPONSORS_MANAGE]);

    const res = await server.inject({
      method: "DELETE",
      url: "/api/challenges/999999",
      headers: asUser(admin),
    });
    expect(res.statusCode).toBe(404);
  });
});
