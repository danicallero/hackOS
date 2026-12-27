import "./env.js";
import { CAPABILITIES } from "@hackos/shared/capabilities";
import type { Language } from "@hackos/shared/locale";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import type { App } from "../../src/app.js";
import { pool } from "../../src/db/pool.js";
import { asUser, buildTestApp, createUserWithCapabilities, truncateAll } from "../helpers.js";

/** H50: which language a schedule text is filed under. */

let app: App;
let editor: number;

beforeAll(async () => {
  app = await buildTestApp();
});

beforeEach(async () => {
  await truncateAll();
  editor = await createUserWithCapabilities([CAPABILITIES.SCHEDULE_MANAGE]);
  await accountIn("es");
});

afterAll(async () => {
  await app?.close();
  const { stopQueues } = await import("../../src/lib/queues.js");
  const { closeValkey } = await import("../../src/lib/valkey.js");
  await stopQueues();
  await closeValkey();
  await pool.end();
});

const accountIn = (language: Language) =>
  pool.query(`UPDATE users SET language = $2 WHERE id = $1`, [editor, language]);

async function create(texts: Record<string, unknown>, translations?: Record<string, unknown>) {
  const res = await app.inject({
    method: "POST",
    url: "/api/schedule",
    headers: asUser(editor),
    payload: {
      startsAt: new Date(Date.now() + 3_600_000).toISOString(),
      endsAt: new Date(Date.now() + 7_200_000).toISOString(),
      ...texts,
    },
  });
  expect(res.statusCode).toBe(201);
  if (translations) await translate(res.json().id, translations);
  return res.json();
}

async function translate(id: number, translations: Record<string, unknown>) {
  const res = await app.inject({
    method: "PUT",
    url: `/api/schedule/${id}/translations`,
    headers: asUser(editor),
    payload: { translations },
  });
  expect(res.statusCode).toBe(200);
  return res.json();
}

async function edit(id: number, payload: Record<string, unknown>) {
  const res = await app.inject({
    method: "PATCH",
    url: `/api/schedule/${id}`,
    headers: asUser(editor),
    payload,
  });
  expect(res.statusCode).toBe(200);
  return res.json();
}

describe("the language the client names", () => {
  it("wins over the account's on create", async () => {
    const item = await create({ title: "Opening", titleLanguage: "en" });
    expect(item).toMatchObject({ title: "Opening", primaryLanguage: "en" });
  });

  it("wins over the account's on edit and keeps the previous text", async () => {
    const { id } = await create({ title: "Apertura", titleLanguage: "es" });
    expect(await edit(id, { title: "Opening", titleLanguage: "en" })).toMatchObject({
      title: "Opening",
      primaryLanguage: "en",
      titleI18n: { es: "Apertura" },
    });
  });

  it("never leaves the old description under the new title's language", async () => {
    const { id } = await create({
      title: "Apertura",
      description: "Puertas a las diez",
      titleLanguage: "es",
    });
    expect(await edit(id, { title: "Opening", titleLanguage: "en" })).toMatchObject({
      description: null,
      descriptionI18n: { es: "Puertas a las diez" },
    });
  });

  it("keeps a description on its own in the language it names", async () => {
    const { id } = await create({ title: "Apertura", titleLanguage: "es" });
    expect(await edit(id, { description: "Doors at ten", titleLanguage: "en" })).toMatchObject({
      title: "Apertura",
      description: null,
      primaryLanguage: "es",
      descriptionI18n: { en: "Doors at ten" },
    });
  });
});

describe("an edit that leaves the title alone", () => {
  it("moves nothing when the screen shows a translation", async () => {
    const { id } = await create(
      { title: "Apertura", titleLanguage: "es" },
      { en: { title: "Opening" } },
    );
    expect(
      await edit(id, { title: "Opening", titleLanguage: "en", location: "Patio" }),
    ).toMatchObject({
      title: "Apertura",
      primaryLanguage: "es",
      titleI18n: { en: "Opening" },
      location: "Patio",
    });
  });

  it("corrects the main text through its own language", async () => {
    const { id } = await create(
      { title: "Apertura", titleLanguage: "es" },
      { en: { title: "Opening" } },
    );
    expect(
      await edit(id, {
        title: "Opening",
        titleLanguage: "en",
        translations: { es: { title: "Inauguración" } },
      }),
    ).toMatchObject({
      title: "Inauguración",
      primaryLanguage: "es",
      titleI18n: { en: "Opening" },
    });
    expect(await translate(id, { es: { title: "Bienvenida" } })).toMatchObject({
      title: "Bienvenida",
      titleI18n: { en: "Opening" },
    });
    const { rows } = await pool.query(
      `SELECT name, name_i18n FROM activities WHERE schedule_id = $1`,
      [id],
    );
    expect(rows[0]).toEqual({ name: "Bienvenida", name_i18n: { en: "Opening" } });
  });
});

describe("a released app that names no language", () => {
  it("still files a new text under the account's", async () => {
    const { id, primaryLanguage } = await create({ title: "Apertura" });
    expect(primaryLanguage).toBe("es");
    await accountIn("en");
    expect(await edit(id, { title: "Opening" })).toMatchObject({
      title: "Opening",
      primaryLanguage: "en",
      titleI18n: { es: "Apertura" },
    });
  });

  it("does not move a title it sends back unchanged", async () => {
    const { id } = await create({ title: "HackUDC", titleLanguage: "es" });
    await accountIn("en");
    expect(await edit(id, { title: "HackUDC", location: "Patio" })).toMatchObject({
      title: "HackUDC",
      primaryLanguage: "es",
      titleI18n: {},
    });
  });
});

describe("moving a misfiled text", () => {
  it("empties the language it leaves and keeps the other translations", async () => {
    const { id } = await create(
      { title: "Opening", description: "Doors at ten", titleLanguage: "es" },
      { gl: { title: "Abertura" } },
    );
    const moved = await edit(id, {
      title: "Opening",
      description: "Doors at ten",
      titleLanguage: "en",
      translations: { gl: { title: "Abertura" }, es: null },
    });
    expect(moved).toMatchObject({
      title: "Opening",
      description: "Doors at ten",
      primaryLanguage: "en",
    });
    expect(moved.titleI18n).toEqual({ gl: "Abertura" });
    expect(moved.descriptionI18n).toEqual({});
  });

  it("swaps two texts in one request", async () => {
    const { id } = await create(
      { title: "Opening", description: "Doors at ten", titleLanguage: "es" },
      { en: { title: "Apertura" } },
    );
    expect(
      await edit(id, {
        title: "Apertura",
        description: null,
        titleLanguage: "es",
        translations: { en: { title: "Opening", description: "Doors at ten" } },
      }),
    ).toMatchObject({
      title: "Apertura",
      description: null,
      primaryLanguage: "es",
      titleI18n: { en: "Opening" },
      descriptionI18n: { en: "Doors at ten" },
    });
  });

  it("never removes the only title", async () => {
    const { id } = await create({ title: "Apertura", titleLanguage: "es" });
    expect(await edit(id, { translations: { es: null } })).toMatchObject({
      title: "Apertura",
      primaryLanguage: "es",
    });
  });
});
