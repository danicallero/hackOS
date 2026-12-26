import { CAPABILITIES } from "@hackos/shared/capabilities";
import type { TranslatableContent } from "@hackos/shared/translation";
import { afterEach, describe, expect, it, vi } from "vitest";
import { config } from "../../src/config.js";
import { pool } from "../../src/db/pool.js";
import { asUser, createUser, createUserWithCapabilities, useTestApp } from "../helpers.js";

/** H50 */
const getApp = useTestApp();

afterEach(() => {
  config.TRANSLATE_PROVIDER = "google";
  config.GOOGLE_TRANSLATE_API_KEY = undefined;
  vi.unstubAllGlobals();
});

interface ProviderRequest {
  q: string[];
  target: string;
  source?: string;
  format: string;
}

function stubProvider(translate = (text: string, target: string) => `${target}:${text}`) {
  config.GOOGLE_TRANSLATE_API_KEY = "test-key";
  const requests: ProviderRequest[] = [];
  vi.stubGlobal(
    "fetch",
    vi.fn(async (_url: string, init: { body: string }) => {
      const body = JSON.parse(init.body) as ProviderRequest;
      requests.push(body);
      return Response.json({
        data: {
          translations: body.q.map((text) => ({ translatedText: translate(text, body.target) })),
        },
      });
    }),
  );
  return requests;
}

const post = async (userId: number, url: string, payload: object) =>
  (await getApp()).inject({ method: "POST", url, headers: asUser(userId), payload });
const suggest = (userId: number, values: object, extra: object = {}) =>
  post(userId, "/api/translations/suggest", { texts: [{ key: "title", values, ...extra }] });
const content = async (userId: number): Promise<TranslatableContent[]> => {
  const res = await (await getApp()).inject({
    method: "GET",
    url: "/api/translations/content",
    headers: asUser(userId),
  });
  expect(res.statusCode).toBe(200);
  return res.json().items;
};

async function addIntolerance(label: object): Promise<number> {
  const { rows } = await pool.query(
    `INSERT INTO food_intolerances (label) VALUES ($1) RETURNING id`,
    [label],
  );
  return rows[0].id;
}

const intoleranceLabel = async (id: number) =>
  (await pool.query(`SELECT label FROM food_intolerances WHERE id = $1`, [id])).rows[0].label;

describe("POST /api/translations/suggest", () => {
  it("fills both blank languages from the only one written, whichever it is", async () => {
    const staff = await createUserWithCapabilities([CAPABILITIES.SCHEDULE_MANAGE]);
    const requests = stubProvider();
    const res = await suggest(staff, { es: "", gl: "Cea", en: "" });
    expect(res.json().texts).toEqual([
      {
        key: "title",
        source: "gl",
        missing: ["es", "en"],
        outdated: [],
        suggestions: { es: "es:Cea", en: "en:Cea" },
      },
    ]);
    expect(requests.every((request) => request.source === "gl")).toBe(true);
  });

  it("translates only the last language when two are written, and nothing when all are", async () => {
    const staff = await createUserWithCapabilities([CAPABILITIES.SCHEDULE_MANAGE]);
    const requests = stubProvider();
    const two = await suggest(staff, { es: "Cena", gl: "", en: "Dinner" });
    expect(two.json().texts[0].suggestions).toEqual({ gl: "gl:Cena" });
    expect(requests).toHaveLength(1);
    const all = await suggest(staff, { es: "Uno", gl: "Un", en: "One" });
    expect(all.json().texts[0]).toMatchObject({ missing: [], outdated: [], suggestions: {} });
    expect(requests).toHaveLength(1);
  });

  it("translates from the language the form names, while it has text", async () => {
    const staff = await createUserWithCapabilities([CAPABILITIES.SCHEDULE_MANAGE]);
    stubProvider();
    const edited = await suggest(
      staff,
      { es: "Uno", gl: "Un", en: "One" },
      { source: "en", retranslate: ["es", "gl", "en"] },
    );
    expect(edited.json().texts[0]).toMatchObject({
      source: "en",
      suggestions: { es: "es:One", gl: "gl:One" },
    });
    const blank = await suggest(staff, { es: "Dos", gl: "", en: "" }, { source: "en" });
    expect(blank.json().texts[0]).toMatchObject({ source: "es" });
  });

  it("pays once per text, and only for the changed paragraph of an edited one", async () => {
    const staff = await createUserWithCapabilities([CAPABILITIES.SCHEDULE_MANAGE]);
    const requests = stubProvider();
    await suggest(staff, { es: "# Cena\n\nEn el patio", gl: "Cea", en: "" });
    expect(requests.map((request) => request.q)).toEqual([["Cena", "En el patio"]]);
    await suggest(staff, { es: "# Cena\n\nEn el patio", gl: "Cea", en: "" });
    expect(requests).toHaveLength(1);
    const edited = await suggest(staff, { es: "# Cena\n\nEn el aula", gl: "Cea", en: "" });
    expect(requests[1]?.q).toEqual(["En el aula"]);
    expect(edited.json().texts[0].suggestions.en).toBe("# en:Cena\n\nen:En el aula");
  });

  it("keeps the formatting when the provider drops its tags", async () => {
    const staff = await createUserWithCapabilities([CAPABILITIES.SCHEDULE_MANAGE]);
    const requests = stubProvider((text, target) =>
      text.includes("<") ? "sin etiquetas" : `${target}:${text}`,
    );
    const res = await suggest(staff, { es: "Trae la **entrada** hoy", gl: "x", en: "" });
    expect(res.json().texts[0].suggestions.en).toBe("en:Trae la **en:entrada** en:hoy");
    expect(requests.map((request) => request.format)).toEqual(["html", "text"]);
  });

  it("marks a translation as outdated once its original changes, never a typed one", async () => {
    const staff = await createUserWithCapabilities([CAPABILITIES.SCHEDULE_MANAGE]);
    stubProvider();
    await suggest(staff, { es: "", gl: "", en: "Lunch" });
    const res = await suggest(staff, {
      es: "es:Lunch",
      gl: "Xantar feito a man",
      en: "Late lunch",
    });
    expect(res.json().texts[0]).toMatchObject({
      source: "gl",
      outdated: ["es"],
    });
    const own = await suggest(staff, { es: "es:Lunch", gl: "gl:Lunch", en: "Late lunch" });
    expect(own.json().texts[0]).toMatchObject({
      source: "en",
      outdated: ["es", "gl"],
      suggestions: { es: "es:Late lunch", gl: "gl:Late lunch" },
    });
  });

  it("treats English saved in every language as untranslated until someone keeps it", async () => {
    const staff = await createUserWithCapabilities([CAPABILITIES.SCHEDULE_MANAGE]);
    stubProvider();
    const text = "Build something for the city";
    const copied = { es: text, gl: text, en: text };
    expect((await suggest(staff, copied)).json().texts[0]).toMatchObject({
      source: "en",
      outdated: ["es", "gl"],
      suggestions: { es: `es:${text}`, gl: `gl:${text}` },
    });
    const pairs = ["es", "gl"].map((target) => ({
      source: "en",
      sourceText: text,
      target,
      targetText: text,
    }));
    await post(staff, "/api/translations/reviewed", { pairs });
    expect((await suggest(staff, copied)).json().texts[0].outdated).toEqual([]);
    const name = { es: "Best AI", gl: "Best AI", en: "Best AI" };
    expect((await suggest(staff, name)).json().texts[0].outdated).toEqual([]);
  });

  it("reuses staff wording and never a representative's", async () => {
    const staff = await createUserWithCapabilities([CAPABILITIES.SCHEDULE_MANAGE]);
    const rep = await createUser();
    await pool.query(
      `WITH e AS (INSERT INTO enterprises (name) VALUES ('Acme') RETURNING id)
       INSERT INTO sponsors (enterprise_id, user_id) SELECT id, $1 FROM e`,
      [rep],
    );
    stubProvider();
    const pair = { source: "es", sourceText: "Cena", target: "en" };
    const record = (userId: number, targetText: string) =>
      post(userId, "/api/translations/reviewed", { pairs: [{ ...pair, targetText }] });
    expect((await record(rep, "Buy Acme")).statusCode).toBe(200);
    const machine = await suggest(staff, { es: "Cena", gl: "Cea", en: "" });
    expect(machine.json().texts[0].suggestions.en).toBe("en:Cena");
    expect((await record(staff, "Supper")).statusCode).toBe(200);
    // H53: approving it again adds nothing, and the text itself stays out.
    expect((await record(staff, "Supper")).statusCode).toBe(200);
    const { rows: entries } = await pool.query(
      "SELECT actor_id, action, after FROM audit_log WHERE entity_type = 'translation' ORDER BY id",
    );
    const after = { count: 1, languages: ["en"] };
    expect(entries).toEqual([
      { actor_id: rep, action: "reviewed", after },
      { actor_id: staff, action: "reviewed", after },
    ]);
    const reviewed = await suggest(staff, { es: "Cena", gl: "Cea", en: "" });
    expect(reviewed.json().texts[0].suggestions.en).toBe("Supper");
  });

  it("refuses participants and reports a missing or failing provider", async () => {
    const values = { es: "Cena", gl: "", en: "" };
    expect((await suggest(await createUser(), values)).statusCode).toBe(403);
    const staff = await createUserWithCapabilities([CAPABILITIES.SCHEDULE_MANAGE]);
    const missing = await suggest(staff, values);
    expect(missing.statusCode).toBe(503);
    expect(missing.json().error.details.code).toBe("translation_unavailable");
    config.GOOGLE_TRANSLATE_API_KEY = "secret-key";
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => new Response("denied", { status: 403 })),
    );
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    const failing = await suggest(staff, values);
    expect(failing.statusCode).toBe(503);
    expect(failing.json().error.details.code).toBe("translation_failed");
    expect(JSON.stringify(log.mock.calls)).not.toContain("secret-key");
    log.mockRestore();
  });
});

describe("reviewing stored content", () => {
  it("lists only what the caller may edit", async () => {
    await addIntolerance({ es: "Gluten", gl: "", en: "" });
    const diets = await createUserWithCapabilities([CAPABILITIES.INTOLERANCES_MANAGE]);
    expect(await content(diets)).toMatchObject([
      { type: "food_intolerance", texts: [{ field: "label", missing: ["gl", "en"] }] },
    ]);
    const events = await createUserWithCapabilities([CAPABILITIES.EVENT_MANAGE]);
    expect((await content(events)).some((item) => item.type === "food_intolerance")).toBe(false);
  });

  const change = {
    field: "label",
    source: "es",
    sourceText: "Lactosa",
    target: "en",
    previousText: "",
    targetText: "Lactose",
  };

  it("approves with audit, and flags the text when the original changes", async () => {
    const staff = await createUserWithCapabilities([CAPABILITIES.INTOLERANCES_MANAGE]);
    const id = await addIntolerance({ es: "Lactosa", gl: "Lactosa", en: "" });
    const body = { type: "food_intolerance", id: String(id), changes: [change] };
    expect((await post(staff, "/api/translations/approve", body)).statusCode).toBe(200);
    expect(await intoleranceLabel(id)).toEqual({ es: "Lactosa", gl: "Lactosa", en: "Lactose" });
    const { rowCount } = await pool.query(
      `SELECT 1 FROM audit_log WHERE actor_id = $1 AND entity_type = 'food_intolerance'`,
      [staff],
    );
    expect(rowCount).toBe(1);

    await pool.query(
      `UPDATE food_intolerances SET label = label || '{"es":"Lácteos"}' WHERE id = $1`,
      [id],
    );
    const [item] = await content(staff);
    expect(item?.texts[0]?.outdated).toEqual(["en"]);

    const kept = { ...change, sourceText: "Lácteos", previousText: "Lactose" };
    expect(
      (await post(staff, "/api/translations/approve", { ...body, changes: [kept] })).statusCode,
    ).toBe(200);
    expect((await content(staff))[0]?.texts[0]?.outdated).toEqual([]);
  });

  it("lets one of two simultaneous reviews win and rejects a stale one", async () => {
    const staff = await createUserWithCapabilities([CAPABILITIES.INTOLERANCES_MANAGE]);
    const id = await addIntolerance({ es: "Lactosa", gl: "Lactosa", en: "" });
    const approve = (targetText: string) =>
      post(staff, "/api/translations/approve", {
        type: "food_intolerance",
        id: String(id),
        changes: [{ ...change, targetText }],
      });
    const results = await Promise.all([approve("Lactose"), approve("Milk sugar")]);
    expect(results.map((res) => res.statusCode).sort()).toEqual([200, 409]);
    const loser = results.find((res) => res.statusCode === 409);
    expect(loser?.json().error.details.code).toBe("translation_changed");
  });

  it("refuses content of another area", async () => {
    const staff = await createUserWithCapabilities([CAPABILITIES.EVENT_MANAGE]);
    const id = await addIntolerance({ es: "Lactosa", gl: "", en: "" });
    const res = await post(staff, "/api/translations/approve", {
      type: "food_intolerance",
      id: String(id),
      changes: [change],
    });
    expect(res.statusCode).toBe(403);
    expect((await intoleranceLabel(id)).en).toBe("");
  });

  it("saves an announcement only one whole language at a time", async () => {
    const staff = await createUserWithCapabilities([CAPABILITIES.ANNOUNCEMENTS_MANAGE]);
    const created = await post(staff, "/api/announcements", {
      title: "Cena",
      body: "En el patio",
      translations: { es: { title: "Cena", body: "En el patio" } },
      notifyUsers: false,
      screenPlacement: "embedded",
    });
    expect(created.statusCode).toBe(201);
    const id = String(created.json().id);
    const title = { ...change, field: "title", sourceText: "Cena", targetText: "Dinner" };
    const body = { ...change, field: "body", sourceText: "En el patio", targetText: "Outside" };
    const approve = (changes: object[]) =>
      post(staff, "/api/translations/approve", { type: "announcement", id, changes });
    const half = await approve([title]);
    expect(half.statusCode).toBe(400);
    expect(half.json().error.details.code).toBe("translation_language_incomplete");
    expect((await approve([title, body])).statusCode).toBe(200);
    const { rows } = await pool.query(`SELECT title, translations FROM announcements`);
    expect(rows[0]).toMatchObject({
      title: "Cena",
      translations: { en: { title: "Dinner", body: "Outside" } },
    });
  });
});

/** Each module saves through its own rules, so each needs its own round trip. */
describe("every kind of content survives a review", () => {
  const es = { es: "Texto", gl: "", en: "" };

  async function seed(admin: number) {
    const starts = new Date(Date.now() + 3_600_000).toISOString();
    const ends = new Date(Date.now() + 7_200_000).toISOString();
    await pool.query(`UPDATE users SET language = 'es' WHERE id = $1`, [admin]);
    const { rows: company } = await pool.query(
      `INSERT INTO enterprises (name, description, description_i18n) VALUES ('Acme', 'Texto', $1) RETURNING id`,
      [es],
    );
    const { rows: sponsor } = await pool.query(
      `INSERT INTO sponsors (enterprise_id, user_id) VALUES ($1, $2) RETURNING id`,
      [company[0].id, await createUser()],
    );
    const panel = {
      version: 1,
      questions: [{ key: "q1", kind: "short_text", label: es, required: false }],
    };
    await pool.query(
      `INSERT INTO challenges (author, title, title_i18n, judging_panel_criteria) VALUES ($1, 'Texto', $2, $3)`,
      [sponsor[0].id, es, panel],
    );
    await pool.query(
      `INSERT INTO sponsor_activities (enterprise_id, title, primary_language) VALUES ($1, 'Texto', 'es')`,
      [company[0].id],
    );
    await pool.query(`INSERT INTO sponsor_faq (id, items) VALUES (1, $1::jsonb)`, [
      JSON.stringify([{ kind: "qa", heading: es, body: es }]),
    ]);
    await pool.query(
      `INSERT INTO sponsor_page_instructions (page_key, body) VALUES ('merch', $1)`,
      [es],
    );
    await pool.query(
      `UPDATE editions
          SET onboarding_config = $1, tagline = 'Texto', tagline_i18n = $2
        WHERE is_current`,
      [
        {
          welcome: { enabled: true, required: false, kinds: [], reaskOnChange: false, message: es },
        },
        es,
      ],
    );
    await addIntolerance(es);
    const template = [{ key: "name", label: es, kind: "text", required: false }];
    const sections = [{ key: "main", title: es }];
    await post(admin, "/api/applications", {
      name: "Form",
      template,
      sections,
      attendance_kind: "participant",
    });
    await pool.query(
      `INSERT INTO project_form_versions (template, sections, created_by) VALUES ($1::jsonb, $2::jsonb, $3)`,
      [JSON.stringify(template), JSON.stringify(sections), admin],
    );
    const item = await post(admin, "/api/schedule", {
      title: "Texto",
      description: "Otro texto",
      type: "workshop",
      startsAt: starts,
      endsAt: ends,
      visibility: "hidden",
      audiences: [],
    });
    expect(item.statusCode).toBe(201);
    await pool.query(
      `INSERT INTO activity_rsvp_settings (activity_id, event_key, enabled, name_i18n)
       SELECT a.id, current_edition(), true, '{"es":"Texto"}' FROM activities a LIMIT 1
       ON CONFLICT (activity_id, event_key) DO UPDATE SET enabled = true, name_i18n = EXCLUDED.name_i18n`,
    );
    await post(admin, "/api/announcements", {
      title: "Texto",
      body: "Texto",
      translations: { es: { title: "Texto", body: "Texto" } },
      notifyUsers: false,
      screenPlacement: "embedded",
    });
  }

  it("lists, approves and then finds nothing missing", async () => {
    const admin = await createUserWithCapabilities([CAPABILITIES.ADMIN_ALL]);
    await seed(admin);
    const before = await content(admin);
    expect(new Set(before.map((item) => item.type))).toEqual(
      new Set([
        "announcement",
        "application",
        "certificate_type",
        "challenge",
        "enterprise",
        "event",
        "food_intolerance",
        "onboarding",
        "project_form",
        "rsvp",
        "schedule",
        "sponsor_activity",
        "sponsor_faq",
        "sponsor_page",
      ]),
    );
    for (const item of before) {
      const changes = item.texts.flatMap((text) =>
        text.missing.map((target) => ({
          field: text.field,
          source: text.source,
          sourceText: text.source ? text.values[text.source] : "",
          target,
          previousText: "",
          targetText: `${target} ${text.field}`,
        })),
      );
      if (changes.length === 0) continue;
      const res = await post(admin, "/api/translations/approve", {
        type: item.type,
        id: item.id,
        changes,
      });
      expect([item.type, res.statusCode, res.statusCode === 200 ? "" : res.body]).toEqual([
        item.type,
        200,
        "",
      ]);
    }
    const after = await content(admin);
    expect(after.flatMap((item) => item.texts.flatMap((text) => text.missing))).toEqual([]);
    expect(after.map((item) => item.type)).toEqual(before.map((item) => item.type));
    const { rows } = await pool.query(
      `SELECT s.title_i18n, a.name_i18n FROM schedule s JOIN activities a ON a.schedule_id = s.id`,
    );
    expect(rows[0].name_i18n).toEqual(rows[0].title_i18n);
  });

  it("edits a certificate under its own validation", async () => {
    const staff = await createUserWithCapabilities([CAPABILITIES.PRESENCE_MANAGE]);
    const type = (await content(staff)).find(
      (item) =>
        item.type === "certificate_type" && item.texts.some((text) => text.field === "body"),
    );
    const text = type?.texts.find((item) => item.field === "body");
    if (!type || !text) throw new Error("No certificate type with a body is seeded");
    const res = await post(staff, "/api/translations/approve", {
      type: type.type,
      id: type.id,
      changes: [
        {
          field: "body",
          source: "es",
          sourceText: text.values.es,
          target: "en",
          previousText: text.values.en,
          targetText: "Hello {nombre}",
        },
      ],
    });
    expect(res.statusCode).toBe(400);
  });
});
