import "./env.js";
import { CAPABILITIES } from "@hackos/shared/capabilities";
import { beforeEach, describe, expect, it } from "vitest";
import { pool } from "../../src/db/pool.js";
import { asUser, createUser, createUserWithCapabilities, useTestApp } from "../helpers.js";
import { groupOf } from "./fixtures.js";

/** H43-H45: admin-created challenge templates, sponsor ownership, public reveal. */

const getApp = useTestApp();

beforeEach(async () => {
  await pool.query(
    `UPDATE queue_settings SET schedule_start_at = NULL, schedule_end_at = NULL WHERE id = 1`,
  );
});

async function createEnterprise(name = `ent-${crypto.randomUUID()}`): Promise<number> {
  const { rows } = await pool.query(`INSERT INTO enterprises (name) VALUES ($1) RETURNING id`, [
    name,
  ]);
  return rows[0].id;
}

async function createOwnedChallenge(ownerUserId: number, visibility = "hidden"): Promise<number> {
  const enterpriseId = await createEnterprise();
  const sponsor = await pool.query(
    `INSERT INTO sponsors (enterprise_id, user_id) VALUES ($1, $2) RETURNING id`,
    [enterpriseId, ownerUserId],
  );
  const challenge = await pool.query(
    `INSERT INTO challenges (author, title, description, visibility)
     VALUES ($1, 'Owned Challenge', 'Draft details', $2) RETURNING id`,
    [sponsor.rows[0].id, visibility],
  );
  return challenge.rows[0].id;
}

describe("challenge lifecycle (H43-H45)", () => {
  it("names an untitled challenge after its enterprise", async () => {
    const server = await getApp();
    const admin = await createUserWithCapabilities([CAPABILITIES.SPONSORS_MANAGE]);
    const enterpriseId = await createEnterprise("Acme");

    const created = await server.inject({
      method: "POST",
      url: "/api/challenges",
      headers: asUser(admin),
      payload: { enterpriseId },
    });
    expect(created.statusCode).toBe(201);
    expect(created.json()).toMatchObject({
      title: "Acme challenge",
      title_i18n: { es: "Reto de Acme", gl: "Reto de Acme" },
    });
  });

  it("lets admins create a hidden draft template bound to an enterprise", async () => {
    const server = await getApp();
    const admin = await createUserWithCapabilities([CAPABILITIES.SPONSORS_MANAGE]);
    const enterpriseId = await createEnterprise("Acme");
    const revealAt = new Date(Date.now() + 3600_000).toISOString();

    const created = await server.inject({
      method: "POST",
      url: "/api/challenges",
      headers: asUser(admin),
      payload: {
        enterpriseId,
        title: "Acme AI Challenge",
        description: "Build something useful",
        prizes: [{ name: "1000 EUR", link: "https://acme.test/prize" }],
        availableFrom: revealAt,
      },
    });
    expect(created.statusCode).toBe(201);
    expect(created.json().visibility).toBe("hidden");
    expect(created.json().available_from).toBe(revealAt);

    const publicBefore = await server.inject({ method: "GET", url: "/api/public/challenges" });
    expect(publicBefore.json().items).toHaveLength(0);

    const author = await pool.query(
      `SELECT s.enterprise_id
         FROM challenges c
         JOIN sponsors s ON s.id = c.author
        WHERE c.id = $1`,
      [created.json().id],
    );
    expect(author.rows[0].enterprise_id).toBe(enterpriseId);

    const versions = await pool.query(`SELECT count(*)::int AS n FROM challenge_versions`);
    expect(versions.rows[0].n).toBe(1);
  });

  it("publishes immediately and cancels a pending reveal when unpublished", async () => {
    const server = await getApp();
    const admin = await createUserWithCapabilities([CAPABILITIES.SPONSORS_MANAGE]);
    const enterpriseId = await createEnterprise("PublicCo");
    const created = await server.inject({
      method: "POST",
      url: "/api/challenges",
      headers: asUser(admin),
      payload: { enterpriseId, title: "Public Prize" },
    });
    const challengeId = created.json().id;

    const revealAt = new Date(Date.now() + 3600_000).toISOString();
    const future = await server.inject({
      method: "POST",
      url: `/api/challenges/${challengeId}/publish`,
      headers: asUser(admin),
      payload: { availableFrom: revealAt },
    });
    expect(future.statusCode).toBe(200);
    expect(future.json().visibility).toBe("visible");
    expect(future.json().available_from).toBe(revealAt);

    const visibleDespiteFutureTrigger = await server.inject({
      method: "GET",
      url: "/api/public/challenges",
    });
    expect(visibleDespiteFutureTrigger.json().items).toHaveLength(1);

    const hidden = await server.inject({
      method: "POST",
      url: `/api/challenges/${challengeId}/unpublish`,
      headers: asUser(admin),
    });
    expect(hidden.json().visibility).toBe("hidden");
    expect(hidden.json().available_from).toBeNull();

    const now = await server.inject({
      method: "POST",
      url: `/api/challenges/${challengeId}/publish`,
      headers: asUser(admin),
      payload: {},
    });
    expect(now.statusCode).toBe(200);

    const visible = await server.inject({ method: "GET", url: "/api/public/challenges" });
    expect(visible.json().items).toHaveLength(1);
    expect(visible.json().items[0].title.en).toBe("Public Prize");
    expect(visible.json().items[0].enterprise.name).toBe("PublicCo");
  });

  it("only staff can make a challenge mandatory, even before reveal", async () => {
    const server = await getApp();
    const rep = await createUser();
    const admin = await createUserWithCapabilities([CAPABILITIES.CHALLENGES_MANAGE]);
    const id = await createOwnedChallenge(rep);
    const request = (userId: number) =>
      server.inject({
        method: "PATCH",
        url: `/api/challenges/${id}`,
        headers: asUser(userId),
        payload: { mandatory: true },
      });

    expect((await request(rep)).statusCode).toBe(403);
    const { rows } = await pool.query(`SELECT mandatory FROM challenges WHERE id = $1`, [id]);
    expect(rows[0].mandatory).toBe(false);

    // H44: the single read names the owning company for the editor preview.
    const read = await server.inject({
      method: "GET",
      url: `/api/challenges/${id}`,
      headers: asUser(rep),
    });
    expect(read.json().enterprise).toMatchObject({ logoUrl: null, name: expect.any(String) });

    const allowed = await request(admin);
    expect(allowed.statusCode).toBe(200);
    expect(allowed.json().mandatory).toBe(true);
  });

  it("scheduled visibility worker flips due hidden challenges and leaves future triggers hidden", async () => {
    const due = await createOwnedChallenge(await createUser(), "hidden");
    const future = await createOwnedChallenge(await createUser(), "hidden");
    const alreadyVisible = await createOwnedChallenge(await createUser(), "visible");
    await pool.query(
      `UPDATE challenges
          SET available_from = CASE
            WHEN id = $1 THEN now() - interval '1 minute'
            WHEN id = $2 THEN now() + interval '1 hour'
            WHEN id = $3 THEN now() + interval '1 hour'
          END
        WHERE id = ANY($4::int[])`,
      [due, future, alreadyVisible, [due, future, alreadyVisible]],
    );

    const { runScheduledVisibilityPublisherOnce } = await import(
      "../../src/modules/challenges/visibility-publisher.js"
    );
    const result = await runScheduledVisibilityPublisherOnce();
    expect(result.challenges).toEqual([due]);

    const { rows } = await pool.query(
      `SELECT id, visibility FROM challenges WHERE id = ANY($1::int[]) ORDER BY id`,
      [[due, future, alreadyVisible]],
    );
    expect(Object.fromEntries(rows.map((r) => [Number(r.id), r.visibility]))).toEqual({
      [due]: "visible",
      [future]: "hidden",
      [alreadyVisible]: "visible",
    });
  });

  it("lets linked sponsor reps access/edit without sponsor portal capability before publish", async () => {
    const server = await getApp();
    const owner = await createUser();
    const challengeId = await createOwnedChallenge(owner);

    const mine = await server.inject({
      method: "GET",
      url: "/api/challenges/mine",
      headers: asUser(owner),
    });
    expect(mine.statusCode).toBe(200);
    expect(mine.json().challenges).toHaveLength(1);

    const edit = await server.inject({
      method: "PATCH",
      url: `/api/challenges/${challengeId}`,
      headers: asUser(owner),
      payload: { description: "Sponsor-owned edit" },
    });
    expect(edit.statusCode).toBe(200);
    expect(edit.json().description).toBe("Sponsor-owned edit");

    const scheduleEdit = await server.inject({
      method: "PATCH",
      url: `/api/challenges/${challengeId}`,
      headers: asUser(owner),
      payload: { availableFrom: new Date(Date.now() + 3600_000).toISOString() },
    });
    expect(scheduleEdit.statusCode).toBe(403);
  });

  it("fails closed across sponsor enterprises while preserving owner and wildcard access", async () => {
    const server = await getApp();
    const owner = await createUser();
    const foreignOwner = await createUser();
    const challengeId = await createOwnedChallenge(owner);
    const foreignChallengeId = await createOwnedChallenge(foreignOwner);

    expect(
      (
        await server.inject({
          method: "PATCH",
          url: `/api/challenges/${challengeId}`,
          payload: { description: "x" },
        })
      ).statusCode,
    ).toBe(401);
    expect(
      (
        await server.inject({
          method: "PATCH",
          url: `/api/challenges/${foreignChallengeId}`,
          headers: asUser(owner),
          payload: { description: "x" },
        })
      ).statusCode,
    ).toBe(403);
    expect(
      (
        await server.inject({
          method: "GET",
          url: `/api/challenges/${challengeId}/panel/preview`,
          headers: asUser(owner),
        })
      ).statusCode,
    ).toBe(200);

    const wildcard = await createUserWithCapabilities([CAPABILITIES.ADMIN_ALL]);
    expect(
      (
        await server.inject({
          method: "PATCH",
          url: `/api/challenges/${foreignChallengeId}`,
          headers: asUser(wildcard),
          payload: { description: "global" },
        })
      ).statusCode,
    ).toBe(200);
  });

  it("resets a cleared waiting-area cap to the default for the challenge and its rooms (H44, H46)", async () => {
    const server = await getApp();
    const admin = await createUserWithCapabilities([CAPABILITIES.SPONSORS_MANAGE]);
    const challengeId = await createOwnedChallenge(await createUser());
    const room = await pool.query("INSERT INTO rooms (name) VALUES ('Judging room') RETURNING id");
    const roomId = room.rows[0].id;
    const groupId = await groupOf(challengeId);
    await pool.query(
      "INSERT INTO room_enterprises (room_id, enterprise_id) SELECT $1, enterprise_id FROM queue_groups WHERE id = $2",
      [roomId, groupId],
    );
    await pool.query("INSERT INTO room_queue_groups (room_id, queue_group_id) VALUES ($1, $2)", [
      roomId,
      groupId,
    ]);
    await pool.query("INSERT INTO room_queue_state (room_id) VALUES ($1) ON CONFLICT DO NOTHING", [
      roomId,
    ]);
    const roomCap = async () =>
      (
        await pool.query("SELECT max_in_waiting_area FROM room_queue_state WHERE room_id = $1", [
          roomId,
        ])
      ).rows[0].max_in_waiting_area;

    const patch = (maxInWaitingArea: number | null) =>
      server.inject({
        method: "PATCH",
        url: `/api/challenges/${challengeId}`,
        headers: asUser(admin),
        payload: { maxInWaitingArea },
      });

    const paused = await patch(0);
    expect(paused.statusCode, paused.body).toBe(200);
    expect(paused.json().max_in_waiting_area).toBe(0);
    expect(await roomCap()).toBe(0);
    const cleared = await patch(null);
    expect(cleared.statusCode, cleared.body).toBe(200);
    expect(cleared.json().max_in_waiting_area).toBe(2);
    expect(await roomCap()).toBe(2);
  });

  it("persists and clears challenge reveal time through the main update route", async () => {
    const server = await getApp();
    const admin = await createUserWithCapabilities([CAPABILITIES.SPONSORS_MANAGE]);
    const challengeId = await createOwnedChallenge(await createUser());
    const revealAt = new Date(Date.now() + 3600_000).toISOString();

    const scheduled = await server.inject({
      method: "PATCH",
      url: `/api/challenges/${challengeId}`,
      headers: asUser(admin),
      payload: { availableFrom: revealAt },
    });
    expect(scheduled.statusCode).toBe(200);
    expect(scheduled.json().available_from).toBe(revealAt);

    const fetched = await server.inject({
      method: "GET",
      url: `/api/challenges/${challengeId}`,
      headers: asUser(admin),
    });
    expect(fetched.statusCode).toBe(200);
    expect(fetched.json().available_from).toBe(revealAt);

    const cleared = await server.inject({
      method: "PATCH",
      url: `/api/challenges/${challengeId}`,
      headers: asUser(admin),
      payload: { availableFrom: null },
    });
    expect(cleared.statusCode).toBe(200);
    expect(cleared.json().available_from).toBeNull();
  });

  it("freezes visible general fields for sponsors, while admins can still edit", async () => {
    const server = await getApp();
    const owner = await createUser();
    const admin = await createUserWithCapabilities([CAPABILITIES.SPONSORS_MANAGE]);
    const challengeId = await createOwnedChallenge(owner, "visible");

    const sponsorEdit = await server.inject({
      method: "PATCH",
      url: `/api/challenges/${challengeId}`,
      headers: asUser(owner),
      payload: { description: "Too late" },
    });
    expect(sponsorEdit.statusCode).toBe(403);

    const sponsorPanelEdit = await server.inject({
      method: "PATCH",
      url: `/api/challenges/${challengeId}`,
      headers: asUser(owner),
      payload: { judgingPanelCriteria: [] },
    });
    expect(sponsorPanelEdit.statusCode).toBe(200);

    const sponsorTimingEdit = await server.inject({
      method: "PATCH",
      url: `/api/challenges/${challengeId}`,
      headers: asUser(owner),
      payload: { targetSeconds: 120 },
    });
    expect(sponsorTimingEdit.statusCode).toBe(200);
    expect(sponsorTimingEdit.json().target_seconds_per_team).toBe(120);

    const adminEdit = await server.inject({
      method: "PATCH",
      url: `/api/challenges/${challengeId}`,
      headers: asUser(admin),
      payload: {
        title: "Admin title",
        description: "Admin correction",
        criteria: "Admin criteria",
        prizes: [{ name: "Admin prize", link: null }],
        judgingPanelCriteria: [],
        targetSeconds: 120,
        maxInWaitingArea: 3,
        visibility: "hidden",
        availableFrom: null,
      },
    });
    expect(adminEdit.statusCode).toBe(200);
    expect(adminEdit.json().description).toBe("Admin correction");
    expect(adminEdit.json().title).toBe("Admin title");
    expect(adminEdit.json().visibility).toBe("hidden");
    expect(adminEdit.json().target_seconds_per_team).toBe(120);
    expect(adminEdit.json().max_in_waiting_area).toBe(3);
    const { rows: versions } = await pool.query(
      `SELECT snapshot FROM challenge_versions WHERE challenge_id = $1 ORDER BY id DESC LIMIT 1`,
      [challengeId],
    );
    expect(versions[0].snapshot).toMatchObject({
      title: "Admin title",
      visibility: "hidden",
      available_from: null,
    });

    const adminVisibilityEdit = await server.inject({
      method: "PATCH",
      url: `/api/challenges/${challengeId}`,
      headers: asUser(admin),
      payload: { visibility: "visible" },
    });
    expect(adminVisibilityEdit.statusCode).toBe(200);
    expect(adminVisibilityEdit.json().visibility).toBe("visible");
  });

  it("treats the wildcard capability as an admin for challenge edits", async () => {
    const server = await getApp();
    const admin = await createUserWithCapabilities([CAPABILITIES.ADMIN_ALL]);
    const challengeId = await createOwnedChallenge(await createUser(), "visible");

    const edit = await server.inject({
      method: "PATCH",
      url: `/api/challenges/${challengeId}`,
      headers: asUser(admin),
      payload: { visibility: "hidden", title: "Superadmin correction" },
    });
    expect(edit.statusCode).toBe(200);
    expect(edit.json()).toMatchObject({
      title: "Superadmin correction",
      visibility: "hidden",
    });
  });

  it("bulk visibility changes clear a pending available_from so the publisher cannot undo them (H45)", async () => {
    const server = await getApp();
    const admin = await createUserWithCapabilities([CAPABILITIES.SPONSORS_MANAGE]);
    const hiddenOne = await createOwnedChallenge(await createUser());
    const visibleOne = await createOwnedChallenge(await createUser(), "visible");
    await pool.query(
      `UPDATE challenges SET available_from = now() - interval '1 minute' WHERE id = ANY($1::int[])`,
      [[hiddenOne, visibleOne]],
    );

    const hide = await server.inject({
      method: "POST",
      url: "/api/challenges/visibility",
      headers: asUser(admin),
      payload: { ids: [visibleOne], visible: false },
    });
    expect(hide.statusCode).toBe(200);
    const reveal = await server.inject({
      method: "POST",
      url: "/api/challenges/visibility",
      headers: asUser(admin),
      payload: { ids: [hiddenOne], visible: true },
    });
    expect(reveal.statusCode).toBe(200);

    const { rows } = await pool.query(
      `SELECT id, visibility, available_from FROM challenges WHERE id = ANY($1::int[])`,
      [[hiddenOne, visibleOne]],
    );
    expect(rows.every((r) => r.available_from === null)).toBe(true);

    const { runScheduledVisibilityPublisherOnce } = await import(
      "../../src/modules/challenges/visibility-publisher.js"
    );
    await runScheduledVisibilityPublisherOnce();
    const after = await pool.query(`SELECT visibility FROM challenges WHERE id = $1`, [visibleOne]);
    expect(after.rows[0].visibility).toBe("hidden");
  });

  it("bulk-reveals and hides challenges from the list (H45)", async () => {
    const server = await getApp();
    const admin = await createUserWithCapabilities([CAPABILITIES.SPONSORS_MANAGE]);
    const a = await createOwnedChallenge(await createUser());
    const b = await createOwnedChallenge(await createUser());

    const reveal = await server.inject({
      method: "POST",
      url: "/api/challenges/visibility",
      headers: asUser(admin),
      payload: { ids: [a, b], visible: true },
    });
    expect(reveal.statusCode).toBe(200);
    expect(reveal.json().updated).toEqual(expect.arrayContaining([a, b]));

    const publicNow = await server.inject({ method: "GET", url: "/api/public/challenges" });
    expect(publicNow.json().items).toHaveLength(2);

    const hide = await server.inject({
      method: "POST",
      url: "/api/challenges/visibility",
      headers: asUser(admin),
      payload: { ids: [a], visible: false },
    });
    expect(hide.statusCode).toBe(200);

    const publicAfter = await server.inject({ method: "GET", url: "/api/public/challenges" });
    expect(publicAfter.json().items).toHaveLength(1);
  });

  it("stores per-language title/criteria and keeps title synced to English (H44)", async () => {
    const server = await getApp();
    const admin = await createUserWithCapabilities([CAPABILITIES.SPONSORS_MANAGE]);
    const enterpriseId = await createEnterprise("I18nCo");

    const created = await server.inject({
      method: "POST",
      url: "/api/challenges",
      headers: asUser(admin),
      payload: {
        enterpriseId,
        title: "AI Prize",
        titleI18n: { en: "AI Prize", es: "Premio IA", gl: "Premio de IA" },
        descriptionI18n: { en: "Build it", es: "Constrúyelo", gl: "Constrúeo" },
        criteria: "Impact",
        criteriaI18n: { en: "Impact", es: "Impacto", gl: "Impacto gl" },
      },
    });
    expect(created.statusCode).toBe(201);
    expect(created.json().title).toBe("AI Prize");
    expect(created.json().title_i18n).toEqual({
      en: "AI Prize",
      es: "Premio IA",
      gl: "Premio de IA",
    });
    expect(created.json().description).toBe("Build it");
    expect(created.json().description_i18n.es).toBe("Constrúyelo");
    expect(created.json().criteria_i18n.es).toBe("Impacto");
    const id = created.json().id;

    const patched = await server.inject({
      method: "PATCH",
      url: `/api/challenges/${id}`,
      headers: asUser(admin),
      payload: { titleI18n: { en: "New Title", es: "Título nuevo", gl: "Novo título" } },
    });
    expect(patched.statusCode).toBe(200);
    expect(patched.json().title).toBe("New Title");
    expect(patched.json().title_i18n.gl).toBe("Novo título");

    const fetched = await server.inject({
      method: "GET",
      url: `/api/challenges/${id}`,
      headers: asUser(admin),
    });
    expect(fetched.json().title).toEqual({
      en: "New Title",
      es: "Título nuevo",
      gl: "Novo título",
    });
    expect(fetched.json().description).toEqual({
      en: "Build it",
      es: "Constrúyelo",
      gl: "Constrúeo",
    });
    expect(fetched.json().criteria).toEqual({
      en: "Impact",
      es: "Impacto",
      gl: "Impacto gl",
    });
  });

  describe("challenges:manage capability (H8)", () => {
    it("lets a CHALLENGES_MANAGE-only holder create, list, edit, and reveal any challenge", async () => {
      const server = await getApp();
      const manager = await createUserWithCapabilities([CAPABILITIES.CHALLENGES_MANAGE]);
      const enterpriseId = await createEnterprise("ChallengeMgrCo");

      const created = await server.inject({
        method: "POST",
        url: "/api/challenges",
        headers: asUser(manager),
        payload: { enterpriseId, title: "Managed Challenge" },
      });
      expect(created.statusCode).toBe(201);
      const id = created.json().id;

      // Also reaches a challenge it doesn't own, unlike a plain sponsor rep.
      const otherId = await createOwnedChallenge(await createUser());
      const list = await server.inject({
        method: "GET",
        url: "/api/challenges",
        headers: asUser(manager),
      });
      expect(list.json().challenges.map((c: { id: number }) => c.id)).toEqual(
        expect.arrayContaining([id, otherId]),
      );

      const edited = await server.inject({
        method: "PATCH",
        url: `/api/challenges/${id}`,
        headers: asUser(manager),
        payload: { title: "Renamed" },
      });
      expect(edited.statusCode).toBe(200);

      const revealed = await server.inject({
        method: "POST",
        url: "/api/challenges/visibility",
        headers: asUser(manager),
        payload: { ids: [id], visible: true },
      });
      expect(revealed.statusCode).toBe(200);
    });

    it("denies challenge creation and management to an unrelated capability holder", async () => {
      const server = await getApp();
      const unrelated = await createUserWithCapabilities([CAPABILITIES.USERS_READ]);
      const enterpriseId = await createEnterprise("DeniedCo");

      const created = await server.inject({
        method: "POST",
        url: "/api/challenges",
        headers: asUser(unrelated),
        payload: { enterpriseId, title: "Should Fail" },
      });
      expect(created.statusCode).toBe(403);

      const ownedId = await createOwnedChallenge(await createUser());
      const edited = await server.inject({
        method: "PATCH",
        url: `/api/challenges/${ownedId}`,
        headers: asUser(unrelated),
        payload: { title: "Should Fail" },
      });
      expect(edited.statusCode).toBe(403);
    });
  });
});

describe("challenge patch field rules (H44)", () => {
  async function patch(userId: number, id: number, payload: Record<string, unknown>) {
    return (await getApp()).inject({
      method: "PATCH",
      url: `/api/challenges/${id}`,
      headers: asUser(userId),
      payload,
    });
  }
  const row = async (id: number) =>
    (await pool.query(`SELECT * FROM challenges WHERE id = $1`, [id])).rows[0];

  it("keeps schedule, visibility and mandatory staff-only for the owner", async () => {
    const rep = await createUser();
    const id = await createOwnedChallenge(rep);
    for (const payload of [
      { availableFrom: new Date(Date.now() + 3_600_000).toISOString() },
      { visibility: "visible" },
      { mandatory: true },
    ]) {
      const denied = await patch(rep, id, payload);
      expect(denied.statusCode, JSON.stringify(payload)).toBe(403);
    }
    const unchanged = await row(id);
    expect(unchanged).toMatchObject({ visibility: "hidden", mandatory: false });
    expect(unchanged.available_from).toBeNull();
  });

  it("freezes general fields for the owner once visible but still lets admins edit them", async () => {
    const rep = await createUser();
    const admin = await createUserWithCapabilities([CAPABILITIES.CHALLENGES_MANAGE]);
    const id = await createOwnedChallenge(rep, "visible");
    expect((await patch(rep, id, { title: "Owner edit" })).statusCode).toBe(403);
    expect((await patch(rep, id, { targetSeconds: 120 })).statusCode).toBe(200);
    expect((await row(id)).title).toBe("Owned Challenge");
    expect((await patch(admin, id, { title: "Admin edit" })).statusCode).toBe(200);
    expect((await row(id)).title).toBe("Admin edit");
  });

  it("writes plain fields, prizes, target time and the reveal schedule", async () => {
    const admin = await createUserWithCapabilities([CAPABILITIES.CHALLENGES_MANAGE]);
    const id = await createOwnedChallenge(await createUser());
    const revealAt = new Date(Date.now() + 3_600_000).toISOString();
    const prizes = [{ name: "Gold" }];
    const res = await patch(admin, id, {
      title: "Plain title",
      description: "Plain description",
      criteria: "Plain criteria",
      prizes,
      targetSeconds: 300,
      availableFrom: revealAt,
      mandatory: true,
      visibility: "hidden",
    });
    expect(res.statusCode, res.body).toBe(200);
    const stored = await row(id);
    expect(stored).toMatchObject({
      title: "Plain title",
      description: "Plain description",
      criteria: "Plain criteria",
      target_seconds_per_team: 300,
      mandatory: true,
      visibility: "hidden",
    });
    expect(stored.prizes).toEqual(prizes);
    expect(stored.available_from.toISOString()).toBe(revealAt);

    const cleared = await patch(admin, id, { prizes: null, availableFrom: null });
    expect(cleared.statusCode, cleared.body).toBe(200);
    const after = await row(id);
    expect(after.prizes).toBeNull();
    expect(after.available_from).toBeNull();
  });

  it("derives title, description and criteria from the English translation, keeping the title when it is blank", async () => {
    const admin = await createUserWithCapabilities([CAPABILITIES.CHALLENGES_MANAGE]);
    const id = await createOwnedChallenge(await createUser());
    const i18n = (en: string) => ({ en, es: "es", gl: "gl" });
    const blank = await patch(admin, id, {
      titleI18n: i18n("  "),
      descriptionI18n: i18n("Described"),
      criteriaI18n: i18n("  "),
    });
    expect(blank.statusCode, blank.body).toBe(200);
    expect(await row(id)).toMatchObject({
      title: "Owned Challenge",
      description: "Described",
      criteria: null,
      title_i18n: i18n("  "),
    });

    const cleared = await patch(admin, id, {
      descriptionI18n: null,
      criteriaI18n: null,
    });
    expect(cleared.statusCode, cleared.body).toBe(200);
    expect(await row(id)).toMatchObject({
      title: "Owned Challenge",
      description: "",
      criteria: null,
      description_i18n: null,
      criteria_i18n: null,
    });
  });

  it("records one snapshot and one audit row per edit", async () => {
    const admin = await createUserWithCapabilities([CAPABILITIES.CHALLENGES_MANAGE]);
    const id = await createOwnedChallenge(await createUser());
    expect((await patch(admin, id, { title: "Versioned" })).statusCode).toBe(200);
    const versions = await pool.query(
      `SELECT snapshot FROM challenge_versions WHERE challenge_id = $1`,
      [id],
    );
    expect(versions.rows).toHaveLength(1);
    const audits = await pool.query(
      `SELECT changed_fields FROM audit_log WHERE entity_type = 'challenge' AND entity_id = $1 AND action = 'updated'`,
      [String(id)],
    );
    expect(audits.rows).toHaveLength(1);
    expect(audits.rows[0].changed_fields).toEqual(["title"]);
  });
});
