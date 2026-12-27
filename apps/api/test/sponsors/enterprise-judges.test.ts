import "./env.js";
import { CAPABILITIES } from "@hackos/shared/capabilities";
import { describe, expect, it } from "vitest";
import { pool } from "../../src/db/pool.js";
import { asUser, createUser, createUserWithCapabilities, useTestApp } from "../helpers.js";

/** H46: every member of a company, and nobody else, judges its challenges and the rooms serving them. */

const getApp = useTestApp();

async function createEnterpriseWithChallenge(name: string) {
  const enterprise = await pool.query(`INSERT INTO enterprises (name) VALUES ($1) RETURNING id`, [
    name,
  ]);
  const enterpriseId = Number(enterprise.rows[0].id);
  const rep = await createUser();
  await pool.query(`INSERT INTO sponsors (enterprise_id, user_id) VALUES ($1, $2)`, [
    enterpriseId,
    rep,
  ]);
  const challenge = await pool.query(
    `INSERT INTO challenges (enterprise_id, title) VALUES ($1, $2) RETURNING id`,
    [enterpriseId, `${name} challenge`],
  );
  return { enterpriseId, rep, challengeId: Number(challenge.rows[0].id) };
}

async function createServingRoom(enterpriseId: number, challengeId: number): Promise<number> {
  const room = await pool.query(
    `INSERT INTO rooms (name, enterprise_id, enterprise_assigned_at, is_paused)
     VALUES ('Sala 1', $1, now(), true) RETURNING id`,
    [enterpriseId],
  );
  const roomId = Number(room.rows[0].id);
  await pool.query(
    `UPDATE rooms SET queue_group_id = qgc.queue_group_id, queue_assigned_at = now()
       FROM queue_group_challenges qgc WHERE qgc.challenge_id = $2 AND rooms.id = $1`,
    [roomId, challengeId],
  );
  return roomId;
}

async function request(
  method: "GET" | "POST" | "DELETE",
  url: string,
  userId: number,
  payload?: object,
) {
  const app = await getApp();
  return app.inject({ method, url, headers: asUser(userId), ...(payload ? { payload } : {}) });
}

const sponsorManager = () =>
  createUserWithCapabilities([CAPABILITIES.SPONSORS_MANAGE, CAPABILITIES.QUEUE_ADMIN]);
const ids = (rows: { userId: number }[]) => rows.map((row) => row.userId).sort();

describe("who judges for a company (H46)", () => {
  it("lists its members to a representative and gives nobody else the list", async () => {
    const { enterpriseId, rep } = await createEnterpriseWithChallenge("MineCo");
    const { rep: foreignRep } = await createEnterpriseWithChallenge("TheirCo");
    const url = `/api/enterprises/${enterpriseId}/judges`;

    const listed = await request("GET", url, rep);
    expect(listed.statusCode).toBe(200);
    expect(ids(listed.json().judges)).toEqual([rep]);
    expect(listed.json().judges[0]).not.toHaveProperty("external");

    expect((await request("GET", url, foreignRep)).statusCode).toBe(403);
    expect((await request("GET", url, await createUser())).statusCode).toBe(403);
    expect((await (await getApp()).inject({ method: "GET", url })).statusCode).toBe(401);
    const unknown = await request("GET", "/api/enterprises/9999999/judges", await sponsorManager());
    expect(unknown.statusCode).toBe(404);
  });

  it("has no way to add or remove a judge who is not a member", async () => {
    const { enterpriseId, rep } = await createEnterpriseWithChallenge("ClosedCo");
    const admin = await sponsorManager();
    const outsider = await createUser();
    const url = `/api/enterprises/${enterpriseId}/judges`;
    expect((await request("POST", url, admin, { userId: outsider })).statusCode).toBe(404);
    expect((await request("DELETE", `${url}/${rep}`, admin)).statusCode).toBe(404);
  });

  it("offers every account to a sponsor manager, and the accounts to no representative", async () => {
    const { enterpriseId, rep } = await createEnterpriseWithChallenge("CandidateCo");
    const outsider = await createUser();
    const url = `/api/enterprises/${enterpriseId}/judge-candidates`;
    const offered = await request("GET", url, await sponsorManager());
    expect(offered.statusCode).toBe(200);
    expect(offered.json().users.map((user: { id: number }) => user.id)).toContain(outsider);
    expect((await request("GET", url, rep)).statusCode).toBe(403);
  });

  it("opens the company's challenges and rooms to a member until they leave", async () => {
    const admin = await sponsorManager();
    const own = await createEnterpriseWithChallenge("MembersCo");
    const other = await createEnterpriseWithChallenge("ElsewhereCo");
    const roomId = await createServingRoom(own.enterpriseId, own.challengeId);
    const member = await createUser();
    const members = `/api/enterprises/${own.enterpriseId}/members`;
    const statuses = async () => [
      (await request("GET", `/api/queue/rooms/${roomId}/view`, member)).statusCode,
      (await request("GET", "/api/challenges", member)).statusCode,
      (await request("GET", `/api/challenges/${own.challengeId}/panel/preview`, member)).statusCode,
    ];

    expect(await statuses()).toEqual([403, 403, 403]);
    expect((await request("POST", members, admin, { userId: member })).statusCode).toBe(201);
    expect(await statuses()).toEqual([200, 200, 200]);

    const challenges = await request("GET", "/api/challenges", member);
    expect(challenges.json().challenges.map((c: { id: number }) => c.id)).toEqual([
      own.challengeId,
    ]);
    const foreignPanel = `/api/challenges/${other.challengeId}/panel/preview`;
    expect((await request("GET", foreignPanel, member)).statusCode).toBe(403);
    const assignments = await request("GET", `/api/queue/rooms/${roomId}/assignments`, admin);
    expect(
      assignments
        .json()
        .judges.map((j: { user_id: number }) => j.user_id)
        .sort(),
    ).toEqual([own.rep, member].sort());

    expect((await request("DELETE", `${members}/${member}`, admin)).statusCode).toBe(200);
    expect(await statuses()).toEqual([403, 403, 403]);
  });

  it("gives nothing to a row left in enterprise_judges by the previous release", async () => {
    const { enterpriseId, rep, challengeId } = await createEnterpriseWithChallenge("LeftoverCo");
    const roomId = await createServingRoom(enterpriseId, challengeId);
    const outside = await createUser();
    await pool.query(`INSERT INTO enterprise_judges (enterprise_id, user_id) VALUES ($1, $2)`, [
      enterpriseId,
      outside,
    ]);
    for (const url of [
      `/api/queue/rooms/${roomId}/view`,
      "/api/challenges",
      `/api/challenges/${challengeId}/panel/preview`,
      "/api/repos",
    ])
      expect((await request("GET", url, outside)).statusCode, url).toBe(403);
    expect((await request("GET", "/api/me", outside)).json().isSponsorRep).toBe(false);
    const listed = await request("GET", `/api/enterprises/${enterpriseId}/judges`, rep);
    expect(ids(listed.json().judges)).toEqual([rep]);
  });

  it("tells the scanner who is a member, under the name installed apps read too", async () => {
    const { rep } = await createEnterpriseWithChallenge("ScannerCo");
    const outsider = await createUser();
    const { scannerSnapshot } = await import("../../src/modules/logistics/scanner-sync.js");
    const { people } = await scannerSnapshot();
    const flags = (userId: number) => {
      const person = people.find((row) => row.userId === userId);
      return [person?.isSponsorRep, person?.isEnterpriseJudge];
    };
    expect(flags(rep)).toEqual([true, true]);
    expect(flags(outsider)).toEqual([false, false]);
  });
});
