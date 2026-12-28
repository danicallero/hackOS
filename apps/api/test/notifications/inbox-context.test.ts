import { LANGS } from "@hackos/shared/locale";
import { describe, expect, it } from "vitest";
import { pool } from "../../src/db/pool.js";
import { notify } from "../../src/modules/notifications/service.js";
import { asUser, createUser, useTestApp } from "../helpers.js";
import { createEnterpriseChallenges } from "../queue/fixtures.js";

/** H50: the inbox shows a face and a logo, so each item says who and what it is about. */
describe("who and what an inbox notification is about (H50)", () => {
  const getApp = useTestApp();

  async function send(userId: number, category: string, payload: object) {
    await notify(pool, { userId, category, channels: ["in_app"], payload });
  }

  async function inbox(userId: number) {
    const response = await (await getApp()).inject({
      method: "GET",
      url: "/api/me/notifications",
      headers: asUser(userId),
    });
    expect(response.statusCode).toBe(200);
    return response.json().items;
  }

  const text = { subject: "s", body: "b" };

  it("names the sender with their photo, and nobody once the account is closed (H54)", async () => {
    const reader = await createUser();
    const sender = await createUser();
    await pool.query(
      `UPDATE users SET name = 'Ada', surname = 'Vidal', photo_key = $2, photo_updated_at = now()
        WHERE id = $1`,
      [sender, `profiles/${sender}/photo/${"ab".repeat(16)}.jpg`],
    );
    await send(reader, "queue", { ...text, actorId: sender });
    expect((await inbox(reader))[0]).toMatchObject({
      actor: {
        id: sender,
        name: "Ada Vidal",
        photoUrl: `/api/users/${sender}/photo?v=abababababab`,
      },
      about: null,
    });

    await pool.query(`UPDATE users SET account_state = 'removal_pending' WHERE id = $1`, [sender]);
    expect((await inbox(reader))[0].actor).toBeNull();
  });

  it("carries the company of a challenge, only while it is public (H45)", async () => {
    const reader = await createUser();
    const { enterpriseId, challengeIds } = await createEnterpriseChallenges(1);
    await pool.query(
      `UPDATE enterprises SET visibility = 'visible', name = 'Faro', logo_url = 'https://logo.test/f.png' WHERE id = $1`,
      [enterpriseId],
    );
    await send(reader, "queue", { ...text, challengeId: challengeIds[0] });
    await send(reader, "challenge", { ...text, vars: { challengeId: challengeIds[0] } });
    const company = {
      kind: "company",
      id: enterpriseId,
      name: "Faro",
      logoUrl: "https://logo.test/f.png",
    };
    expect((await inbox(reader)).map((item: { about: unknown }) => item.about)).toEqual([
      company,
      company,
    ]);

    await pool.query(`UPDATE enterprises SET visibility = 'hidden' WHERE id = $1`, [enterpriseId]);
    expect((await inbox(reader))[0].about).toBeNull();
  });

  it("carries the kind of an activity, with a logo when a single company runs it (H51)", async () => {
    const reader = await createUser();
    const { rows } = await pool.query(
      `INSERT INTO schedule (title, type, starts_at, ends_at, visibility)
       VALUES ('Cena', 'meal', now(), now() + interval '1 hour', 'shown') RETURNING id`,
    );
    const scheduleId = rows[0].id;
    await send(reader, `schedule:${scheduleId}`, text);
    const activity = { kind: "activity", id: scheduleId, type: "meal", logoUrl: null };
    expect((await inbox(reader))[0].about).toEqual(activity);

    for (const [position, name] of ["Faro", "Nimbus"].entries()) {
      await pool.query(
        `WITH company AS (
           INSERT INTO enterprises (name, logo_url, visibility)
           VALUES ($2, 'https://logo.test/' || $2, 'visible') RETURNING id)
         INSERT INTO schedule_enterprises (schedule_id, enterprise_id, position)
         SELECT $1, id, $3 FROM company`,
        [scheduleId, name, position + 1],
      );
      expect((await inbox(reader))[0].about).toEqual({
        ...activity,
        logoUrl: position === 0 ? "https://logo.test/Faro" : null,
      });
    }
  });

  it("survives a payload that points to nothing or to something else", async () => {
    const reader = await createUser();
    await send(reader, "queue", { ...text, actorId: "1", challengeId: 999_999 });
    await send(reader, "schedule:999999", text);
    await send(reader, "schedule:type:meal", text);
    for (const item of await inbox(reader))
      expect(item).toMatchObject({ actor: null, about: null });
  });

  const vars = {
    name: "Marta",
    applicationName: "Participants",
    eventName: "HackUDC",
    projectName: "Kelp",
    inviterName: "Ada",
  };

  it.each(
    LANGS,
  )("has the short text of the push, without an email's greeting, in %s", async (language) => {
    const userId = await createUser();
    await pool.query(`UPDATE users SET language = $2 WHERE id = $1`, [userId, language]);
    for (const template of [
      "project.invite",
      "application.waitlisted",
      "application.returned",
      "application.confirmationReminder",
    ])
      await notify(pool, {
        userId,
        category: "application",
        channels: ["in_app"],
        payload: { template, vars },
      });
    const { rows } = await pool.query(
      `SELECT payload FROM notification_outbox WHERE user_id = $1 ORDER BY id`,
      [userId],
    );
    expect(rows).toHaveLength(4);
    expect(rows[0].payload.subject).toMatch(/^Ada .*Kelp$/);
    for (const { payload } of rows) {
      expect(payload.body).toBeTruthy();
      expect(payload.body).not.toMatch(/^(Hi|Hola|Ola)\b/);
    }
  });
});
