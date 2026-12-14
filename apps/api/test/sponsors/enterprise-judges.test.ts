import "./env.js";
import { CAPABILITIES } from "@hackos/shared/capabilities";
import { describe, expect, it } from "vitest";
import { pool } from "../../src/db/pool.js";
import { asUser, createUser, createUserWithCapabilities, useTestApp } from "../helpers.js";

/**
 * The judge roster is enterprise-scoped (`enterprise_judges`): whoever is on
 * it judges every challenge that enterprise authors and every room currently
 * serving one, replacing the room-scoped `room_judges` grant.
 */

const getApp = useTestApp();

/** Enterprise + a rep + a challenge authored by that rep's sponsor row. */
async function createEnterpriseWithChallenge(name: string) {
  const enterprise = await pool.query(`INSERT INTO enterprises (name) VALUES ($1) RETURNING id`, [
    name,
  ]);
  const rep = await createUser();
  const sponsor = await pool.query(
    `INSERT INTO sponsors (enterprise_id, user_id) VALUES ($1, $2) RETURNING id`,
    [enterprise.rows[0].id, rep],
  );
  const challenge = await pool.query(
    `INSERT INTO challenges (author, title) VALUES ($1, $2) RETURNING id`,
    [sponsor.rows[0].id, `${name} challenge`],
  );
  return {
    enterpriseId: Number(enterprise.rows[0].id),
    rep,
    challengeId: Number(challenge.rows[0].id),
  };
}

describe("enterprise judge roster", () => {
  it("lets an owning rep add, list and remove a judge, and audits both mutations", async () => {
    const a = await getApp();
    const { enterpriseId, rep } = await createEnterpriseWithChallenge("RosterCo");
    const judge = await createUser();

    const added = await a.inject({
      method: "POST",
      url: `/api/enterprises/${enterpriseId}/judges`,
      headers: asUser(rep),
      payload: { userId: judge },
    });
    expect(added.statusCode).toBe(201);
    expect(added.json().userId).toBe(judge);

    const listed = await a.inject({
      method: "GET",
      url: `/api/enterprises/${enterpriseId}/judges`,
      headers: asUser(rep),
    });
    expect(listed.statusCode).toBe(200);
    expect(
      listed
        .json()
        .judges.map((j: { userId: number }) => j.userId)
        .sort(),
    ).toEqual([rep, judge].sort());

    const removed = await a.inject({
      method: "DELETE",
      url: `/api/enterprises/${enterpriseId}/judges/${judge}`,
      headers: asUser(rep),
    });
    expect(removed.statusCode).toBe(200);
    expect(
      (await pool.query(`SELECT 1 FROM enterprise_judges WHERE enterprise_id = $1`, [enterpriseId]))
        .rowCount,
    ).toBe(0);

    const audits = await pool.query(
      `SELECT action, actor_id FROM audit_log
        WHERE entity_type = 'enterprise' AND action IN ('judge_added', 'judge_removed')
        ORDER BY id ASC`,
    );
    expect(audits.rows).toMatchObject([
      { action: "judge_added", actor_id: rep },
      { action: "judge_removed", actor_id: rep },
    ]);
  });

  it("fires the judge.enterprise_assigned/removed role-grant triggers, scoped to the enterprise (H8)", async () => {
    const a = await getApp();
    const { enterpriseId, rep } = await createEnterpriseWithChallenge("TriggerCo");
    const { enterpriseId: otherEnterpriseId } =
      await createEnterpriseWithChallenge("OtherTriggerCo");
    const judgeRole = await pool.query(
      `INSERT INTO roles (name, position) VALUES ('judge-trigger-role', 999999) RETURNING id`,
    );
    const roleId = Number(judgeRole.rows[0].id);
    await pool.query(
      `INSERT INTO role_grant_rules (role_id, trigger_event, action, enterprise_id)
       VALUES ($1, 'judge.enterprise_assigned', 'grant', $2),
              ($1, 'judge.enterprise_removed', 'revoke', $2)`,
      [roleId, enterpriseId],
    );
    const judge = await createUser();

    const added = await a.inject({
      method: "POST",
      url: `/api/enterprises/${enterpriseId}/judges`,
      headers: asUser(rep),
      payload: { userId: judge },
    });
    expect(added.statusCode).toBe(201);
    expect(
      (
        await pool.query(`SELECT 1 FROM user_roles WHERE user_id = $1 AND role_id = $2`, [
          judge,
          roleId,
        ])
      ).rowCount,
    ).toBe(1);

    // The rule is scoped to `enterpriseId`, not `otherEnterpriseId`: adding a
    // judge there must not grant the role.
    const otherJudge = await createUser();
    await a.inject({
      method: "POST",
      url: `/api/enterprises/${otherEnterpriseId}/judges`,
      headers: asUser(rep),
      payload: { userId: otherJudge },
    });
    expect(
      (
        await pool.query(`SELECT 1 FROM user_roles WHERE user_id = $1 AND role_id = $2`, [
          otherJudge,
          roleId,
        ])
      ).rowCount,
    ).toBe(0);

    const removed = await a.inject({
      method: "DELETE",
      url: `/api/enterprises/${enterpriseId}/judges/${judge}`,
      headers: asUser(rep),
    });
    expect(removed.statusCode).toBe(200);
    expect(
      (
        await pool.query(`SELECT 1 FROM user_roles WHERE user_id = $1 AND role_id = $2`, [
          judge,
          roleId,
        ])
      ).rowCount,
    ).toBe(0);
  });

  it("refuses a rep of another enterprise, an unrelated account and its own judges", async () => {
    const a = await getApp();
    const { enterpriseId } = await createEnterpriseWithChallenge("MineCo");
    const { rep: foreignRep } = await createEnterpriseWithChallenge("TheirCo");
    const outsider = await createUser();
    const judge = await createUser();

    const admin = await createUserWithCapabilities([CAPABILITIES.QUEUE_ADMIN]);
    await a.inject({
      method: "POST",
      url: `/api/enterprises/${enterpriseId}/judges`,
      headers: asUser(admin),
      payload: { userId: judge },
    });

    for (const actor of [foreignRep, outsider, judge]) {
      const res = await a.inject({
        method: "POST",
        url: `/api/enterprises/${enterpriseId}/judges`,
        headers: asUser(actor),
        payload: { userId: outsider },
      });
      expect(res.statusCode).toBe(403);
      const read = await a.inject({
        method: "GET",
        url: `/api/enterprises/${enterpriseId}/judges`,
        headers: asUser(actor),
      });
      expect(read.statusCode).toBe(403);
    }

    const anonymous = await a.inject({
      method: "GET",
      url: `/api/enterprises/${enterpriseId}/judges`,
    });
    expect(anonymous.statusCode).toBe(401);
  });

  it("revokes the judge role only when no judge assignment remains in the edition (H8)", async () => {
    const a = await getApp();
    const first = await createEnterpriseWithChallenge("FirstJudgeCo");
    const second = await createEnterpriseWithChallenge("SecondJudgeCo");
    const role = await pool.query(
      `INSERT INTO roles (name, position) VALUES ('judge-revoke-role', 999999) RETURNING id`,
    );
    const roleId = Number(role.rows[0].id);
    await pool.query(
      `INSERT INTO role_grant_rules (role_id, trigger_event, action)
       VALUES ($1, 'judge.enterprise_assigned', 'grant'),
              ($1, 'judge.enterprise_removed', 'revoke')`,
      [roleId],
    );
    const judge = await createUser();
    for (const { enterpriseId, rep } of [first, second]) {
      const added = await a.inject({
        method: "POST",
        url: `/api/enterprises/${enterpriseId}/judges`,
        headers: asUser(rep),
        payload: { userId: judge },
      });
      expect(added.statusCode).toBe(201);
    }
    const hasRole = async () =>
      (
        await pool.query(`SELECT 1 FROM user_roles WHERE user_id = $1 AND role_id = $2`, [
          judge,
          roleId,
        ])
      ).rowCount === 1;
    expect(await hasRole()).toBe(true);

    await a.inject({
      method: "DELETE",
      url: `/api/enterprises/${first.enterpriseId}/judges/${judge}`,
      headers: asUser(first.rep),
    });
    expect(await hasRole()).toBe(true);

    await a.inject({
      method: "DELETE",
      url: `/api/enterprises/${second.enterpriseId}/judges/${judge}`,
      headers: asUser(second.rep),
    });
    expect(await hasRole()).toBe(false);
  });

  it("rejects a duplicate add, an unknown user and an unknown enterprise", async () => {
    const a = await getApp();
    const { enterpriseId, rep } = await createEnterpriseWithChallenge("DupCo");
    const judge = await createUser();

    const first = await a.inject({
      method: "POST",
      url: `/api/enterprises/${enterpriseId}/judges`,
      headers: asUser(rep),
      payload: { userId: judge },
    });
    expect(first.statusCode).toBe(201);

    const again = await a.inject({
      method: "POST",
      url: `/api/enterprises/${enterpriseId}/judges`,
      headers: asUser(rep),
      payload: { userId: judge },
    });
    expect(again.statusCode).toBe(409);

    const unknownUser = await a.inject({
      method: "POST",
      url: `/api/enterprises/${enterpriseId}/judges`,
      headers: asUser(rep),
      payload: { userId: 9_999_999 },
    });
    expect(unknownUser.statusCode).toBe(404);

    const admin = await createUserWithCapabilities([CAPABILITIES.QUEUE_ADMIN]);
    const unknownEnterprise = await a.inject({
      method: "GET",
      url: "/api/enterprises/9999999/judges",
      headers: asUser(admin),
    });
    expect(unknownEnterprise.statusCode).toBe(404);

    const notAJudge = await a.inject({
      method: "DELETE",
      url: `/api/enterprises/${enterpriseId}/judges/${rep}`,
      headers: asUser(rep),
    });
    expect(notAJudge.statusCode).toBe(404);
  });

  it("offers every account as a candidate, not just the enterprise's own reps", async () => {
    const a = await getApp();
    const { enterpriseId, rep } = await createEnterpriseWithChallenge("OutsideCo");
    const outsider = await createUser();

    const res = await a.inject({
      method: "GET",
      url: `/api/enterprises/${enterpriseId}/judge-candidates`,
      headers: asUser(rep),
    });
    expect(res.statusCode).toBe(200);
    const ids = res.json().users.map((u: { id: number }) => u.id);
    expect(ids).toContain(outsider);
    expect(ids).toContain(rep);
  });

  it("grants challenge and room access on add, and revokes it on removal", async () => {
    const a = await getApp();
    const { enterpriseId, rep, challengeId } = await createEnterpriseWithChallenge("AccessCo");
    const judge = await createUser();
    const room = await pool.query(`INSERT INTO rooms (name) VALUES ('Sala roster') RETURNING id`);
    const roomId = Number(room.rows[0].id);
    await pool.query(`INSERT INTO room_enterprises (room_id, enterprise_id) VALUES ($1, $2)`, [
      roomId,
      enterpriseId,
    ]);
    await pool.query(
      `INSERT INTO room_queue_groups (room_id, queue_group_id)
       SELECT $1, queue_group_id FROM queue_group_challenges WHERE challenge_id = $2`,
      [roomId, challengeId],
    );
    await pool.query(`INSERT INTO room_queue_state (room_id, is_paused) VALUES ($1, true)`, [
      roomId,
    ]);

    const roomView = () =>
      a.inject({ method: "GET", url: `/api/queue/rooms/${roomId}/view`, headers: asUser(judge) });
    const visibleChallenges = () =>
      a.inject({ method: "GET", url: "/api/challenges", headers: asUser(judge) });

    expect((await roomView()).statusCode).toBe(403);
    expect((await visibleChallenges()).statusCode).toBe(403);

    await a.inject({
      method: "POST",
      url: `/api/enterprises/${enterpriseId}/judges`,
      headers: asUser(rep),
      payload: { userId: judge },
    });

    expect((await roomView()).statusCode).toBe(200);
    const assigned = await visibleChallenges();
    expect(assigned.statusCode).toBe(200);
    expect(assigned.json().challenges.map((c: { id: number }) => c.id)).toContain(challengeId);
    const me = await a.inject({ method: "GET", url: "/api/me", headers: asUser(judge) });
    expect(me.json().isEnterpriseJudge).toBe(true);
    // H8 full-replacement: no visible role of their own -> no display label
    // (isEnterpriseJudge is the fact to check, not a retired "judge" bucket).
    expect(me.json().visibleRoleName).toBeNull();

    await a.inject({
      method: "DELETE",
      url: `/api/enterprises/${enterpriseId}/judges/${judge}`,
      headers: asUser(rep),
    });

    expect((await roomView()).statusCode).toBe(403);
    expect((await visibleChallenges()).statusCode).toBe(403);
    const afterRemoval = await a.inject({
      method: "GET",
      url: "/api/me",
      headers: asUser(judge),
    });
    expect(afterRemoval.json().isEnterpriseJudge).toBe(false);
  });
});

describe("company members judge by default (H46)", () => {
  it("lists a member as a room judge, scoped to their company, until removed", async () => {
    const a = await getApp();
    const admin = await createUserWithCapabilities([
      CAPABILITIES.SPONSORS_MANAGE,
      CAPABILITIES.QUEUE_ADMIN,
    ]);
    const own = await createEnterpriseWithChallenge("MembersCo");
    const other = await createEnterpriseWithChallenge("ElsewhereCo");
    const member = await createUser();
    const external = await createUser();
    const url = `/api/enterprises/${own.enterpriseId}`;
    for (const [path, userId] of [
      ["members", member],
      ["judges", external],
    ] as const)
      expect(
        (
          await a.inject({
            method: "POST",
            url: `${url}/${path}`,
            headers: asUser(admin),
            payload: { userId },
          })
        ).statusCode,
      ).toBe(201);

    const listed = await a.inject({ method: "GET", url: `${url}/judges`, headers: asUser(member) });
    expect(
      listed
        .json()
        .judges.map((j: { userId: number; external: boolean }) => [j.userId, j.external])
        .sort(),
    ).toEqual(
      [
        [own.rep, false],
        [member, false],
        [external, true],
      ].sort(),
    );

    const room = await pool.query(`INSERT INTO rooms (name) VALUES ('Sala 1') RETURNING id`);
    const group = await pool.query(
      `SELECT queue_group_id AS id FROM queue_group_challenges WHERE challenge_id = $1`,
      [own.challengeId],
    );
    await pool.query(`INSERT INTO room_enterprises (room_id, enterprise_id) VALUES ($1, $2)`, [
      room.rows[0].id,
      own.enterpriseId,
    ]);
    await pool.query(`INSERT INTO room_queue_groups (room_id, queue_group_id) VALUES ($1, $2)`, [
      room.rows[0].id,
      group.rows[0].id,
    ]);
    const assignments = await a.inject({
      method: "GET",
      url: `/api/queue/rooms/${room.rows[0].id}/assignments`,
      headers: asUser(admin),
    });
    expect(
      assignments
        .json()
        .judges.map((j: { user_id: number }) => j.user_id)
        .sort(),
    ).toEqual([own.rep, member, external].sort());

    const panel = (challengeId: number, userId: number) =>
      a.inject({
        method: "GET",
        url: `/api/challenges/${challengeId}/panel/preview`,
        headers: asUser(userId),
      });
    expect((await panel(own.challengeId, member)).statusCode).toBe(200);
    expect((await panel(own.challengeId, external)).statusCode).toBe(200);
    expect((await panel(other.challengeId, member)).statusCode).toBe(403);

    await a.inject({ method: "DELETE", url: `${url}/members/${member}`, headers: asUser(admin) });
    expect((await panel(own.challengeId, member)).statusCode).toBe(403);
    expect((await panel(own.challengeId, external)).statusCode).toBe(200);
  });
});
