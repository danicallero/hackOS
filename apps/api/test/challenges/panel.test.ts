import "./env.js";
import { CAPABILITIES } from "@hackos/shared/capabilities";
import { beforeEach, describe, expect, it } from "vitest";
import { pool } from "../../src/db/pool.js";
import { asUser, createUser, createUserWithCapabilities, useTestApp } from "../helpers.js";

/** H44 */

const getApp = useTestApp();

beforeEach(async () => {
  // queue_settings is not truncated, so an earlier test's judging window would leak into this one.
  await pool.query(
    `UPDATE queue_settings SET schedule_start_at = NULL, schedule_end_at = NULL WHERE id = 1`,
  );
});

const i18n = (t: string) => ({ en: t, es: t, gl: t });
const samplePanel = () => [
  { key: "impact", kind: "scale", label: i18n("Impact"), required: true, min: 0, max: 10 },
  { key: "works", kind: "boolean", label: i18n("Works?"), required: false },
];

async function seedChallenge(ownerUserId: number): Promise<number> {
  const ent = await pool.query(`INSERT INTO enterprises (name) VALUES ($1) RETURNING id`, [
    `ent-${crypto.randomUUID()}`,
  ]);
  await pool.query(`INSERT INTO sponsors (enterprise_id, user_id) VALUES ($1, $2)`, [
    ent.rows[0].id,
    ownerUserId,
  ]);
  const ch = await pool.query(
    `INSERT INTO challenges (enterprise_id, title) VALUES ($1, 'My Challenge') RETURNING id`,
    [ent.rows[0].id],
  );
  return ch.rows[0].id;
}

async function startJudging(): Promise<void> {
  await pool.query(
    `UPDATE queue_settings SET schedule_start_at = now() - interval '5 minutes' WHERE id = 1`,
  );
}

describe("judging panel builder (H44)", () => {
  it("lets the owning sponsor build and preview the panel, and versions it", async () => {
    const a = await getApp();
    const owner = await createUser();
    const challengeId = await seedChallenge(owner);

    const res = await a.inject({
      method: "PATCH",
      url: `/api/challenges/${challengeId}`,
      headers: asUser(owner),
      payload: { judgingPanelCriteria: samplePanel() },
    });
    expect(res.statusCode).toBe(200);
    expect(res.json().judging_panel_criteria).toHaveLength(2);

    const preview = await a.inject({
      method: "GET",
      url: `/api/challenges/${challengeId}/panel/preview`,
      headers: asUser(owner),
    });
    expect(preview.statusCode).toBe(200);
    expect(preview.json().locked).toBe(false);
    expect(preview.json().questions).toHaveLength(2);

    await a.inject({
      method: "PATCH",
      url: `/api/challenges/${challengeId}`,
      headers: asUser(owner),
      payload: { description: "Updated" },
    });
    const versions = await a.inject({
      method: "GET",
      url: `/api/challenges/${challengeId}/versions`,
      headers: asUser(owner),
    });
    expect(versions.json().versions).toHaveLength(2);
  });

  it("lets an org admin edit any challenge", async () => {
    const a = await getApp();
    const owner = await createUser();
    const admin = await createUserWithCapabilities([CAPABILITIES.QUEUE_ADMIN]);
    const challengeId = await seedChallenge(owner);
    const res = await a.inject({
      method: "PATCH",
      url: `/api/challenges/${challengeId}`,
      headers: asUser(admin),
      payload: { judgingPanelCriteria: samplePanel() },
    });
    expect(res.statusCode).toBe(200);
  });

  it("denies a sponsor from another enterprise", async () => {
    const a = await getApp();
    const owner = await createUser();
    const challengeId = await seedChallenge(owner);
    const stranger = await createUser();
    const otherEnt = await pool.query(`INSERT INTO enterprises (name) VALUES ($1) RETURNING id`, [
      `other-${crypto.randomUUID()}`,
    ]);
    await pool.query(`INSERT INTO sponsors (enterprise_id, user_id) VALUES ($1, $2)`, [
      otherEnt.rows[0].id,
      stranger,
    ]);
    const res = await a.inject({
      method: "PATCH",
      url: `/api/challenges/${challengeId}`,
      headers: asUser(stranger),
      payload: { judgingPanelCriteria: samplePanel() },
    });
    expect(res.statusCode).toBe(403);
  });

  it("rejects a malformed panel (scale max <= min)", async () => {
    const a = await getApp();
    const admin = await createUserWithCapabilities([CAPABILITIES.QUEUE_ADMIN]);
    const owner = await createUser();
    const challengeId = await seedChallenge(owner);
    const res = await a.inject({
      method: "PATCH",
      url: `/api/challenges/${challengeId}`,
      headers: asUser(admin),
      payload: {
        judgingPanelCriteria: [{ key: "x", kind: "scale", label: i18n("X"), min: 5, max: 5 }],
      },
    });
    expect(res.statusCode).toBe(400);
  });

  /**
   * H44: organizers fix questions right before judging, so only a submitted evaluation freezes the
   * panel, not the schedule or queue.
   */
  it("stays editable after judging opens, while nobody has been evaluated", async () => {
    const a = await getApp();
    const admin = await createUserWithCapabilities([CAPABILITIES.QUEUE_ADMIN]);
    const owner = await createUser();
    const challengeId = await seedChallenge(owner);
    await startJudging();

    const res = await a.inject({
      method: "PATCH",
      url: `/api/challenges/${challengeId}`,
      headers: asUser(admin),
      payload: { judgingPanelCriteria: samplePanel() },
    });
    expect(res.statusCode).toBe(200);

    const preview = await a.inject({
      method: "GET",
      url: `/api/challenges/${challengeId}/panel/preview`,
      headers: asUser(admin),
    });
    expect(preview.json().locked).toBe(false);
  });

  it("locks the panel once a team has been evaluated, but still allows other edits", async () => {
    const { pool } = await import("../../src/db/pool.js");
    const a = await getApp();
    const admin = await createUserWithCapabilities([CAPABILITIES.QUEUE_ADMIN]);
    const owner = await createUser();
    const challengeId = await seedChallenge(owner);

    const repo = await pool.query(`INSERT INTO repos (name) VALUES ('Judged team') RETURNING id`);
    await pool.query(
      `INSERT INTO queue_entries (challenge_id, repo_id, status, completed_at)
       VALUES ($1, $2, 'completed', now())`,
      [challengeId, repo.rows[0].id],
    );

    const locked = await a.inject({
      method: "PATCH",
      url: `/api/challenges/${challengeId}`,
      headers: asUser(admin),
      payload: { judgingPanelCriteria: samplePanel() },
    });
    expect(locked.statusCode).toBe(409);
    expect(locked.json().error.details.code).toBe("panel_locked");

    const stillFine = await a.inject({
      method: "PATCH",
      url: `/api/challenges/${challengeId}`,
      headers: asUser(admin),
      payload: { description: "Late edit to prose is fine" },
    });
    expect(stillFine.statusCode).toBe(200);

    const preview = await a.inject({
      method: "GET",
      url: `/api/challenges/${challengeId}/panel/preview`,
      headers: asUser(admin),
    });
    expect(preview.json().locked).toBe(true);

    const read = await a.inject({
      method: "GET",
      url: `/api/challenges/${challengeId}`,
      headers: asUser(admin),
    });
    expect(read.json().evaluation_started).toBe(true);
  });

  it("holds the panel lock check against a concurrent first evaluation (H44, H46)", async () => {
    const { pool } = await import("../../src/db/pool.js");
    const a = await getApp();
    const admin = await createUserWithCapabilities([CAPABILITIES.QUEUE_ADMIN]);
    const owner = await createUser();
    const challengeId = await seedChallenge(owner);
    const repo = await pool.query(`INSERT INTO repos (name) VALUES ('Racing team') RETURNING id`);
    const entry = await pool.query(
      `INSERT INTO queue_entries (challenge_id, repo_id, status) VALUES ($1, $2, 'called') RETURNING id`,
      [challengeId, repo.rows[0].id],
    );

    // Same lock order as submission: group, then entry.
    const evaluator = await pool.connect();
    try {
      await evaluator.query("BEGIN");
      await evaluator.query(
        `SELECT qg.id FROM queue_group_challenges qgc
           JOIN queue_groups qg ON qg.id = qgc.queue_group_id
          WHERE qgc.challenge_id = $1 FOR UPDATE OF qg`,
        [challengeId],
      );
      await evaluator.query(
        `UPDATE queue_entries SET status = 'completed', completed_at = now() WHERE id = $1`,
        [entry.rows[0].id],
      );
      const { rows: holders } = await evaluator.query<{ pid: number }>(
        "SELECT pg_backend_pid() AS pid",
      );
      const pid = holders[0]?.pid;
      expect(pid).toEqual(expect.any(Number));
      const save = a
        .inject({
          method: "PATCH",
          url: `/api/challenges/${challengeId}`,
          headers: asUser(admin),
          payload: { judgingPanelCriteria: samplePanel() },
        })
        .then((response) => response);
      await expect
        .poll(
          async () => {
            const { rows } = await pool.query(
              "SELECT 1 FROM pg_stat_activity WHERE $1 = ANY(pg_blocking_pids(pid))",
              [pid],
            );
            return rows.length;
          },
          { timeout: 5000 },
        )
        .toBe(1);
      await evaluator.query("COMMIT");
      const res = await save;
      expect(res.statusCode).toBe(409);
      expect(res.json().error.details.code).toBe("panel_locked");
    } finally {
      try {
        await evaluator.query("ROLLBACK");
      } finally {
        evaluator.release();
      }
    }
  });
});
