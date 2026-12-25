import "./env.js";
import { CAPABILITIES } from "@hackos/shared/capabilities";
import { describe, expect, it } from "vitest";
import { pool } from "../../src/db/pool.js";
import { asUser, createUser, createUserWithCapabilities, useTestApp } from "../helpers.js";

const getApp = useTestApp();

async function company(name: string, rep: number) {
  const { rows } = await pool.query(`INSERT INTO enterprises (name) VALUES ($1) RETURNING id`, [
    name,
  ]);
  const enterpriseId = Number(rows[0].id);
  const sponsor = await pool.query(
    `INSERT INTO sponsors (enterprise_id, user_id) VALUES ($1, $2) RETURNING id`,
    [enterpriseId, rep],
  );
  const challenge = await pool.query(
    `INSERT INTO challenges (author, title, description, criteria, prizes, judging_panel_criteria)
     VALUES ($1, $2, 'Build it', 'Originality', $3, $4) RETURNING id`,
    [
      sponsor.rows[0].id,
      `${name} challenge`,
      JSON.stringify([{ name: `${name} prize`, link: "https://example.com/prize" }]),
      JSON.stringify([{ key: "secret", type: "text", label: "Secret rubric" }]),
    ],
  );
  const merch = await pool.query(
    `INSERT INTO sponsor_merch (enterprise_id, location, item) VALUES ($1, 'stand', $2) RETURNING id`,
    [enterpriseId, `${name} pins`],
  );
  return {
    id: enterpriseId,
    sponsorId: Number(sponsor.rows[0].id),
    challengeId: Number(challenge.rows[0].id),
    merchId: Number(merch.rows[0].id),
  };
}

async function setup() {
  const app = await getApp();
  const rep = await createUser();
  const otherRep = await createUser();
  const admin = await createUserWithCapabilities([CAPABILITIES.SPONSORS_MANAGE]);
  const mine = await company("Mine", rep);
  const theirs = await company("Theirs", otherRep);
  const get = (url: string, user?: number) =>
    app.inject({ method: "GET", url, headers: user ? asUser(user) : {} });
  const put = (page: string, payload: Record<string, unknown>, user = admin) =>
    app.inject({
      method: "PUT",
      url: `/api/sponsor-pages/${page}`,
      headers: asUser(user),
      payload,
    });
  const merchItems = async (user = rep) =>
    (await get("/api/sponsor-merch", user))
      .json()
      .items.map((row: { item: string }) => row.item)
      .sort();
  return { app, rep, otherRep, admin, mine, theirs, get, put, merchItems };
}

/** Only a talk with a slot is shared (H69). */
async function giveSlots() {
  await pool.query(
    `WITH hours AS (
       INSERT INTO schedule (title, type, starts_at, ends_at, visibility, sponsor_slot, notes)
       SELECT 'Slot', 'talk', now(), now() + interval '1 hour', 'hidden', true, id::text
         FROM sponsor_activities
       RETURNING id, notes)
     UPDATE sponsor_activities a SET schedule_id = hours.id
       FROM hours WHERE a.id = hours.notes::int`,
  );
}

describe("sponsor cross-company visibility (H71)", () => {
  it("is closed by default and opens each page independently, read-only", async () => {
    const { app, rep, mine, theirs, get, put, merchItems } = await setup();
    const closed = async () => {
      expect((await get("/api/sponsor-challenges", rep)).statusCode).toBe(403);
    };
    await closed();
    expect(await merchItems()).toEqual(["Mine pins"]);
    expect((await get("/api/sponsor-pages/challenges", rep)).json()).toEqual({
      body: { en: "", es: "", gl: "" },
      shared: false,
      dueDate: null,
    });

    expect((await put("merch", { shared: true })).statusCode).toBe(200);
    await closed();
    expect(await merchItems()).toEqual(["Mine pins", "Theirs pins"]);
    const merch = (await get("/api/sponsor-merch", rep)).json();
    expect(merch.enterprises).toEqual([{ id: mine.id, name: "Mine" }]);
    expect(merch.items.map((row: { enterpriseName: string }) => row.enterpriseName).sort()).toEqual(
      ["Mine", "Theirs"],
    );

    await put("merch", { shared: false });
    await put("challenges", { shared: true });
    expect(await merchItems()).toEqual(["Mine pins"]);
    const list = await get("/api/sponsor-challenges", rep);
    expect(list.statusCode).toBe(200);
    expect(list.json().challenges.map((c: { id: number }) => c.id)).toEqual([theirs.challengeId]);
    expect(list.json().challenges).toEqual([
      {
        id: theirs.challengeId,
        enterpriseId: theirs.id,
        enterpriseName: "Theirs",
        title: { en: "Theirs challenge" },
        title_i18n: null,
        description: { en: "Build it" },
        description_i18n: null,
        prizes: [{ name: "Theirs prize", link: "https://example.com/prize" }],
        observations: "",
      },
    ]);
    expect(list.body).not.toContain("Secret rubric");
    expect(list.body).not.toContain("Originality");
    // Companies plan against unrevealed challenges; participants and the public never see them (H45, H71).
    const open = await app.inject({ method: "GET", url: "/api/public/challenges" });
    expect(open.statusCode).toBe(200);
    expect(open.json().items).toEqual([]);
    const participant = await createUser();
    expect((await get("/api/sponsor-challenges", participant)).statusCode).toBe(403);
    expect((await get("/api/challenges", participant)).statusCode).toBe(403);
    expect((await get(`/api/challenges/${theirs.challengeId}`, participant)).statusCode).toBe(403);
    expect((await get(`/api/challenges/${theirs.challengeId}`, rep)).statusCode).toBe(403);

    await put("merch", { shared: true });
    const write = await app.inject({
      method: "PATCH",
      url: `/api/enterprises/${theirs.id}/merch/${theirs.merchId}`,
      headers: asUser(rep),
      payload: { location: "stand", item: "Changed", observations: "" },
    });
    expect(write.statusCode).toBe(403);
    const edit = await app.inject({
      method: "PATCH",
      url: `/api/challenges/${theirs.challengeId}`,
      headers: asUser(rep),
      payload: { description: "Changed" },
    });
    expect(edit.statusCode).toBe(403);
  });

  it("limits readers to sponsors and settings writes to sponsor managers", async () => {
    const { rep, admin, get, put } = await setup();
    const outsider = await createUser();
    await put("challenges", { shared: true });
    for (const url of ["/api/sponsor-challenges", "/api/sponsor-pages/challenges"]) {
      expect((await get(url)).statusCode).toBe(401);
      expect((await get(url, outsider)).statusCode).toBe(403);
    }
    expect((await put("challenges", { shared: false }, rep)).statusCode).toBe(403);
    expect((await put("challenges", {})).statusCode).toBe(400);
    expect((await put("unknown", { shared: true })).statusCode).toBe(400);
    await put("challenges", { shared: false });
    expect((await get("/api/sponsor-challenges", admin)).json().challenges).toHaveLength(2);
  });

  it("gives the schedule page instructions", async () => {
    const { rep, get, put } = await setup();
    const body = {
      en: "One talk per company",
      es: "Una charla por empresa",
      gl: "Unha charla por empresa",
    };
    expect((await put("schedule", { body }, rep)).statusCode).toBe(403);
    expect((await put("schedule", { body })).statusCode).toBe(200);
    expect((await get("/api/sponsor-pages/schedule", rep)).json()).toEqual({
      body,
      shared: false,
      dueDate: null,
    });
  });

  it("shows other companies' talks only while the schedule page is shared", async () => {
    const { rep, admin, theirs, get, put } = await setup();
    const speaker = await createUser({ name: "Ada Speaker" });
    await pool.query(
      `INSERT INTO sponsor_activities
         (enterprise_id, title, description, primary_language, guest_speakers, speaker_user_ids)
       VALUES ($1, 'Their talk', 'About it', 'en', '{Grace Guest}', $2)`,
      [theirs.id, [speaker]],
    );
    await giveSlots();
    expect((await get("/api/sponsor-activities", rep)).statusCode).toBe(403);
    expect((await get("/api/sponsor-activities", admin)).statusCode).toBe(200);

    await put("schedule", { shared: true });
    const list = (await get("/api/sponsor-activities", rep)).json().activities;
    expect(list).toMatchObject([
      {
        title: "Their talk",
        description: "About it",
        speakers: [],
        guestSpeakers: ["Ada Speaker", "Grace Guest"],
        enterprise: { id: theirs.id, name: "Theirs" },
      },
    ]);
    expect((await get("/api/sponsor-activities", await createUser())).statusCode).toBe(403);
    expect((await get("/api/sponsor-activities")).statusCode).toBe(401);
  });

  it("shows a representative of two companies the other one's talks while planning for one (H71)", async () => {
    const { rep, theirs, mine, get, put } = await setup();
    await pool.query(`INSERT INTO sponsors (enterprise_id, user_id) VALUES ($1, $2)`, [
      theirs.id,
      rep,
    ]);
    await pool.query(
      `INSERT INTO sponsor_activities (enterprise_id, title, primary_language)
       VALUES ($1, 'Their talk', 'en'), ($2, 'My talk', 'en')`,
      [theirs.id, mine.id],
    );
    await giveSlots();
    await put("schedule", { shared: true });
    const titles = async (url: string) =>
      (await get(url, rep)).json().activities.map((a: { title: string }) => a.title);
    expect(await titles("/api/sponsor-activities")).toEqual([]);
    expect(await titles(`/api/sponsor-activities?enterpriseId=${mine.id}`)).toEqual(["Their talk"]);
    expect(await titles(`/api/sponsor-activities?enterpriseId=${theirs.id}`)).toEqual(["My talk"]);
    expect((await get("/api/sponsor-activities?enterpriseId=0", rep)).statusCode).toBe(400);
  });

  it("keeps omitted fields and audits each change with before and after", async () => {
    const { admin, get, put } = await setup();
    const body = { en: "Do not repeat prizes", es: "No repitáis", gl: "Non repitades" };
    await put("challenges", { body });
    expect((await put("challenges", { shared: true })).json()).toEqual({
      body,
      shared: true,
      dueDate: null,
    });
    expect((await get("/api/sponsor-pages/challenges", admin)).json()).toEqual({
      body,
      shared: true,
      dueDate: null,
    });
    const { rows } = await pool.query(
      `SELECT actor_id, action, before, after, changed_fields FROM audit_log
        WHERE entity_type = 'sponsor_page_instructions' AND entity_id = 'challenges' ORDER BY id`,
    );
    expect(rows).toHaveLength(2);
    expect(rows[1]).toMatchObject({
      actor_id: admin,
      action: "updated",
      before: { shared: false },
      after: { shared: true },
      changed_fields: ["shared"],
    });
    expect(JSON.stringify(rows)).not.toContain("repeat prizes");
  });

  it("does not leak another edition's entries or settings", async () => {
    const { app, rep, put } = await setup();
    await put("challenges", { shared: true });
    await put("merch", { shared: true });
    await pool.query(
      `INSERT INTO editions (event_key, name, status) VALUES ('future', 'Future', 'active')`,
    );
    const future = await pool.query(
      `INSERT INTO enterprises (name, event_key) VALUES ('Next', 'future') RETURNING id`,
    );
    await pool.query(`INSERT INTO sponsors (enterprise_id, user_id) VALUES ($1, $2)`, [
      future.rows[0].id,
      rep,
    ]);
    const get = (url: string) =>
      app.inject({ method: "GET", url, headers: { ...asUser(rep), "x-edition": "future" } });
    expect((await get("/api/sponsor-challenges")).statusCode).toBe(403);
    expect((await get("/api/sponsor-merch")).json().items).toEqual([]);
    await pool.query(
      `INSERT INTO sponsor_page_instructions (event_key, page_key, shared)
       VALUES ('future', 'challenges', true)`,
    );
    expect((await get("/api/sponsor-challenges")).json().challenges).toEqual([]);
  });
});
