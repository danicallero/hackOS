import "./env.js";
import { CAPABILITIES } from "@hackos/shared/capabilities";
import { describe, expect, it } from "vitest";
import { pool } from "../../src/db/pool.js";
import {
  asUser,
  createUser,
  createUserWithCapabilities,
  expectIdempotentReplay,
  useTestApp,
} from "../helpers.js";
import { createEntrant, createOwnedChallenge, groupOf } from "./fixtures.js";

/** H74 */

const getApp = useTestApp();
const i18n = (t: string) => ({ en: t, es: `${t} es`, gl: `${t} gl` });
const panel = (label: string) => [{ key: "impact", kind: "boolean", label: i18n(label) }];

async function patch(user: number, challengeId: number, payload: Record<string, unknown>) {
  const res = await (await getApp()).inject({
    method: "PATCH",
    url: `/api/challenges/${challengeId}`,
    headers: asUser(user),
    payload,
  });
  expect(res.statusCode).toBe(200);
}

async function latestVersion(challengeId: number): Promise<number> {
  const { rows } = await pool.query(
    `SELECT max(id)::int AS id FROM challenge_versions WHERE challenge_id = $1`,
    [challengeId],
  );
  return rows[0].id;
}

async function restore(user: number, challengeId: number, versionId: number) {
  return (await getApp()).inject({
    method: "POST",
    url: `/api/challenges/${challengeId}/versions/${versionId}/restore`,
    headers: asUser(user),
  });
}

async function seedHistory() {
  const owner = await createUser();
  const admin = await createUserWithCapabilities([CAPABILITIES.CHALLENGES_MANAGE]);
  const id = await createOwnedChallenge(owner, "Seed");
  await patch(owner, id, {
    titleI18n: i18n("First"),
    descriptionI18n: i18n("Old text"),
    criteria: "Old criteria",
    prizes: [{ name: "Gold" }],
    judgingPanelCriteria: panel("Impact"),
    scoring: "room_scorer",
    targetSeconds: 300,
    maxInWaitingArea: 3,
  });
  const first = await latestVersion(id);
  await patch(owner, id, {
    titleI18n: { ...i18n("First"), es: "Cambiado" },
    descriptionI18n: null,
    criteria: null,
    prizes: null,
    judgingPanelCriteria: panel("Reach"),
    scoring: "none",
    targetSeconds: 600,
    maxInWaitingArea: 5,
  });
  return { owner, admin, id, first };
}

async function row(id: number) {
  const { rows } = await pool.query(
    `SELECT c.*, qg.max_in_waiting_area
       FROM challenges c
       JOIN queue_group_challenges qgc ON qgc.challenge_id = c.id
       JOIN queue_groups qg ON qg.id = qgc.queue_group_id
      WHERE c.id = $1`,
    [id],
  );
  return rows[0];
}

describe("restore a challenge version (H74)", () => {
  it("restores content, keeps publication settings, versions and audits it", async () => {
    const { admin, id, first } = await seedHistory();
    await patch(admin, id, {
      visibility: "visible",
      mandatory: true,
      availableFrom: "2030-01-01T10:00:00.000Z",
    });
    const before = await row(id);

    const res = await restore(admin, id, first);

    expect(res.statusCode).toBe(200);
    const after = await row(id);
    expect(after).toMatchObject({
      title: "First",
      title_i18n: i18n("First"),
      description_i18n: i18n("Old text"),
      description: "Old text",
      criteria: "Old criteria",
      criteria_i18n: null,
      prizes: [{ name: "Gold" }],
      target_seconds_per_team: 300,
      max_in_waiting_area: 3,
      visibility: "visible",
      mandatory: true,
      scoring: "room_scorer",
    });
    expect(after.judging_panel_criteria[0].label.en).toBe("Impact");
    expect(after.available_from).toEqual(before.available_from);
    expect(await latestVersion(id)).toBeGreaterThan(first);
    const { rows: audits } = await pool.query(
      `SELECT actor_id FROM audit_log WHERE entity_type = 'challenge' AND entity_id = $1 AND action = 'restored'`,
      [String(id)],
    );
    expect(audits).toEqual([{ actor_id: admin }]);
  });

  it("leaves a shared queue's waiting capacity alone when restoring an old version (H46)", async () => {
    const { admin, id, first } = await seedHistory();
    const { rows } = await pool.query(
      `INSERT INTO challenges (enterprise_id, title) SELECT enterprise_id, 'Second' FROM challenges WHERE id = $1
       RETURNING id`,
      [id],
    );
    await pool.query(
      `UPDATE queue_group_challenges SET queue_group_id = $1 WHERE challenge_id = $2`,
      [await groupOf(id), rows[0].id],
    );

    const res = await restore(admin, id, first);

    expect(res.statusCode, res.body).toBe(200);
    expect(await row(id)).toMatchObject({ title: "First", max_in_waiting_area: 5 });
    // The capacity is the only difference left, and it cannot be restored here.
    const versions = await (await getApp()).inject({
      method: "GET",
      url: `/api/challenges/${id}/versions`,
      headers: asUser(admin),
    });
    const listed = versions.json().versions as Array<{ id: number; restorable: boolean }>;
    expect(listed.find((version) => version.id === first)?.restorable).toBe(false);
  });

  it("refuses another company, an anonymous caller and another challenge's version", async () => {
    const app = await getApp();
    const { owner, id, first } = await seedHistory();
    const other = await createUser();
    const otherId = await createOwnedChallenge(other, "Other");

    expect((await restore(other, id, first)).statusCode).toBe(403);
    expect(
      (await app.inject({ method: "POST", url: `/api/challenges/${id}/versions/${first}/restore` }))
        .statusCode,
    ).toBe(401);
    expect((await restore(other, otherId, first)).statusCode).toBe(404);
    expect((await restore(owner, id, 999_999)).statusCode).toBe(404);
  });

  it("restores the private note and ignores versions taken before it existed", async () => {
    const { owner, id } = await seedHistory();
    await patch(owner, id, { observations: "Needs a socket" });
    const noted = await latestVersion(id);
    await patch(owner, id, { observations: "Changed" });
    expect((await restore(owner, id, noted)).statusCode).toBe(200);
    expect((await row(id)).observations).toBe("Needs a socket");

    await pool.query(
      `UPDATE challenge_versions SET snapshot = snapshot - 'observations' WHERE id = $1`,
      [noted],
    );
    await patch(owner, id, { titleI18n: i18n("Third") });
    expect((await restore(owner, id, noted)).statusCode).toBe(200);
    expect((await row(id)).observations).toBe("Needs a socket");
  });

  it("fails explicitly when nothing differs", async () => {
    const { owner, id } = await seedHistory();
    const res = await restore(owner, id, await latestVersion(id));
    expect(res.statusCode).toBe(409);
    expect(res.json().error.details.code).toBe("version_matches_current");
  });

  it("freezes a visible challenge's public content for its owner", async () => {
    const { owner, admin, id, first } = await seedHistory();
    await patch(admin, id, { visibility: "visible" });
    const res = await restore(owner, id, first);
    expect(res.statusCode).toBe(403);
    expect(res.json().error.details.code).toBe("challenge_visible_locked");
    expect((await row(id)).target_seconds_per_team).toBe(600);
  });

  it("keeps the judging panel locked once a team is evaluated, but not other fields", async () => {
    const { owner, id, first } = await seedHistory();
    await createEntrant(id, "evaluated");

    const locked = await restore(owner, id, first);
    expect(locked.statusCode).toBe(409);
    expect(locked.json().error.details.code).toBe("panel_locked");
    expect((await row(id)).target_seconds_per_team).toBe(600);

    await pool.query(
      `UPDATE challenge_versions SET snapshot = jsonb_set(snapshot, '{judging_panel_criteria}',
         (SELECT judging_panel_criteria FROM challenges WHERE id = $2)) WHERE id = $1`,
      [first, id],
    );
    expect((await restore(owner, id, first)).statusCode).toBe(200);
    expect((await row(id)).target_seconds_per_team).toBe(300);
  });

  it("applies one of two concurrent restores and replays a repeated key", async () => {
    const { owner, admin, id, first } = await seedHistory();
    const results = await Promise.all([restore(owner, id, first), restore(owner, id, first)]);
    expect(results.map((r) => r.statusCode).sort()).toEqual([200, 409]);

    await patch(owner, id, { targetSeconds: 900 });
    await expectIdempotentReplay(
      await getApp(),
      admin,
      {
        method: "POST",
        url: `/api/challenges/${id}/versions/${first}/restore`,
        key: "restore-once",
      },
      200,
      { entityType: "challenge", entityId: id, action: "restored" },
    );
  });
});
