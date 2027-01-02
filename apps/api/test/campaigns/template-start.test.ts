import "./env.js";
import { describe, expect, it } from "vitest";
import { pool } from "../../src/db/pool.js";
import { invalidateSharedCache } from "../../src/lib/shared-cache.js";
import { asUser, createUser, useTestApp } from "../helpers.js";
import { reason } from "./fixtures.js";
import { createProducer, type Headers, renderWorld } from "./render-fixtures.js";
import type { Answer } from "./render-server.js";
import { publishWinners, winnerWorld } from "./winner-fixtures.js";

const getApp = useTestApp();
const world = renderWorld(getApp);
const { call, server } = world;
const { winner } = winnerWorld(world);

const PAGE = { html: "<!doctype html><p>A piece</p>", stillAtSeconds: 4 };
const draws: Answer = (res) =>
  res.writeHead(200, { "content-type": "application/json" }).end(JSON.stringify(PAGE));

const startOf = (headers: Headers, template: string, query = "language=es") =>
  call(headers, "GET", `/templates/${template}/start?${query}`);

const setEdition = (venue = "Facultad de Informática") =>
  pool.query(
    `UPDATE editions SET starts_at = '2027-02-26T16:00:00Z', ends_at = '2027-02-28T15:00:00Z',
            hacking_starts_at = '2027-02-26T20:00:00Z', hacking_ends_at = '2027-02-28T08:00:00Z',
            venue_name = $1, timezone = 'Europe/Madrid'
      WHERE is_current`,
    [venue],
  );

async function plan(
  title: string,
  changes: { type?: string; day?: number; hidden?: boolean } = {},
) {
  const { type = "workshop", day = 27, hidden = false } = changes;
  await pool.query(
    `INSERT INTO schedule (title, title_i18n, type, location, starts_at, ends_at, visibility, guest_speakers)
     VALUES ($1, $2, $3, 'Aula 2.1', $4::timestamptz, $4::timestamptz + interval '1 hour', $5, '{Ana}')`,
    [
      title,
      JSON.stringify({ en: `${title} (en)` }),
      type,
      `2027-02-${day}T09:30:00Z`,
      hidden ? "hidden" : "shown",
    ],
  );
  await invalidateSharedCache("content");
}

describe("what a template starts with (H47, H60, #1420)", () => {
  it("writes the dates, the place and the hours of the edition", async () => {
    const headers = asUser(await createProducer());
    await setEdition();
    const res = await startOf(headers, "announcement");
    expect(res.statusCode, res.body).toBe(200);
    expect(res.json()).toEqual({
      fields: {
        place: "Facultad de Informática",
        dates: "26–28 de febrero de 2027",
        duration: "36 horas",
      },
      subjects: [],
    });
  });

  it("leaves out what does not fit, and everything while the edition has nothing", async () => {
    const headers = asUser(await createProducer());
    await pool.query("UPDATE editions SET starts_at = NULL, venue_name = NULL WHERE is_current");
    expect((await startOf(headers, "countdown")).json()).toEqual({ fields: {}, subjects: [] });
    await setEdition("x".repeat(37));
    expect((await startOf(headers, "announcement")).json().fields).not.toHaveProperty("place");
  });

  it("counts the days of the calendar from the day the post goes out", async () => {
    const headers = asUser(await createProducer());
    await setEdition();
    const on = async (day: string, language = "es") => {
      const { before, number, after } = (
        await startOf(headers, "countdown", `language=${language}&day=${day}`)
      ).json().fields;
      return [before, number, after];
    };
    expect(await on("2027-01-27")).toEqual(["Faltan", "30", "días"]);
    expect(await on("2027-02-25")).toEqual(["Falta", "1", "día"]);
    expect(await on("2027-02-25", "en")).toEqual(["In", "1", "day"]);
    expect(await on("2027-02-26")).toEqual([undefined, undefined, undefined]);
  });

  it("offers the public schedule that is still to come, in the language of the design", async () => {
    const headers = asUser(await createProducer());
    await setEdition();
    await plan("Soldar");
    await plan("Secreto", { hidden: true });
    await plan("Ayer", { day: 26 });
    await plan("Cena", { type: "meal" });
    const activities = await startOf(headers, "activity", "language=en&day=2027-02-27");
    expect(activities.json().subjects).toEqual([
      {
        id: expect.any(String),
        label: "Soldar (en), Saturday 27, 10:30",
        fields: {
          ...{ title: "Soldar (en)", kind: "Workshop", speaker: "Ana" },
          ...{ day: "Saturday 27", time: "10:30", place: "Aula 2.1" },
        },
      },
    ]);
    const meals = await startOf(headers, "meal", "language=es&day=2027-02-27");
    expect(meals.json().subjects.map(({ fields }: { fields: object }) => fields)).toEqual([
      { headline: "Cena", day: "Sábado 27", time: "10:30", place: "Aula 2.1" },
    ]);
    const over = await startOf(headers, "activity", "language=es&day=2027-03-10");
    expect(over.json().subjects).toHaveLength(2);
  });

  it("writes the public schedule of a day, in parts when it is long", async () => {
    const headers = asUser(await createProducer());
    await setEdition();
    await plan("Secreto", { hidden: true });
    await plan("Ayer", { day: 26 });
    await plan("Cena", { type: "meal" });
    await plan(`Taller ${"larguísimo ".repeat(8)}`);
    const read = async () =>
      (await startOf(headers, "schedule", "language=es&day=2027-02-27")).json().subjects;
    const [day, ...others] = await read();
    expect(others).toEqual([]);
    expect(day.label).toBe("Sábado 27, 10:30");
    expect(day.fields).toMatchObject({
      ...{
        day: "Sábado 27",
        activity1: "Cena",
        activity1Time: "10:30",
        activity1Place: "Aula 2.1",
      },
      activity2: expect.stringMatching(/^Taller larguísimo .*larguísimo…$/),
    });
    for (const title of ["A", "B", "C", "D", "E", "F"]) await plan(title);
    const parts = await read();
    expect(parts.map(({ fields }: { fields: object }) => Object.keys(fields).length)).toEqual([
      13, 13,
    ]);
  });

  it("has the posts of every year written, whole and in the three languages", async () => {
    const headers = asUser(await createProducer());
    await setEdition();
    const read = async (template: string, language: string) =>
      (await startOf(headers, template, `language=${language}`)).json().subjects as {
        id: string;
        label: string;
        fields: Record<string, string>;
      }[];
    for (const template of ["information", "notice", "photo"]) {
      const all = await Promise.all(["es", "gl", "en"].map((lang) => read(template, lang)));
      const names = all.map((subjects) =>
        subjects.map(({ id, fields }) => [id, Object.keys(fields).toSorted()]),
      );
      expect(names[1]).toEqual(names[0]);
      expect(names[2]).toEqual(names[0]);
      for (const { id, label, fields } of all.flat()) {
        expect(label).toBe(fields.headline);
        expect(JSON.stringify(fields)).not.toContain(`${id}.`);
      }
    }
    const subjects = await read("information", "es");
    expect(subjects.map(({ label }) => label)).toEqual([
      ...["Qué traer", "Lo ponemos nosotros", "Cómo llegar", "Horario de duchas"],
    ]);
    expect(Object.keys(subjects[0]?.fields ?? {})).toHaveLength(9);
    expect(subjects[2]?.fields).toEqual({
      ...{ headline: "Cómo llegar", lead: "Facultad de Informática", illustration: "bus" },
      ...{ item1: "Viernes 26", item2: "Sábado 27", item3: "Domingo 28" },
    });
  });

  it("names a winner only once anybody can see the result", async () => {
    const { headers } = await winner();
    expect((await startOf(headers, "winners")).json().subjects).toEqual([]);
    await publishWinners(true);
    const [{ label, fields }] = (await startOf(headers, "winners")).json().subjects;
    expect(label).toBe("Arbol vivo, Mejor app: accesibilidad");
    expect(fields).toEqual({
      ...{ project: "Arbol vivo", prize: "Mejor app: accesibilidad", position: "1" },
    });
    await pool.query("UPDATE enterprises SET name = 'Nimbora', visibility = 'visible'");
    const [named] = (await startOf(headers, "winners")).json().subjects;
    expect(named.fields).toMatchObject({ sponsorLabel: "Premio de", sponsor: "Nimbora" });
  });

  it("refuses an unknown template, a wrong day and whoever cannot read campaigns", async () => {
    const headers = asUser(await createProducer());
    const unknown = await startOf(headers, "nothing");
    expect([unknown.statusCode, reason(unknown)]).toEqual([400, "campaign_template_unknown"]);
    expect((await startOf(headers, "countdown", "language=es&day=soon")).statusCode).toBe(400);
    expect((await startOf(asUser(await createUser()), "countdown")).statusCode).toBe(403);
  });
});

describe("previewing a template before there is a piece (#1420)", () => {
  const preview = (headers: Headers, template: string, body: object = {}) =>
    call(headers, "POST", `/templates/${template}/preview`, {
      ...{ language: "es", format: "square", fields: {} },
      ...body,
    });

  it("draws the fields that came and an example of the rest, and stores nothing", async () => {
    const headers = asUser(await createProducer());
    server().next(draws);
    const res = await preview(headers, "countdown", { fields: { number: "12" } });
    expect(res.statusCode, res.body).toBe(200);
    expect(res.json()).toEqual(PAGE);
    expect(server().jobs[0]?.request).toMatchObject({
      ...{ template: "countdown", format: "square", locale: "es" },
      fields: { number: "12", after: "días" },
    });
    const { rows } = await pool.query("SELECT id FROM campaign_pieces");
    expect(rows).toEqual([]);
  });

  it("refuses what the template does not take, and whoever cannot read campaigns", async () => {
    const headers = asUser(await createProducer());
    const long = await preview(headers, "countdown", { fields: { after: "x".repeat(17) } });
    expect([long.statusCode, reason(long)]).toEqual([400, "campaign_render_invalid"]);
    const unknown = await preview(headers, "nothing");
    expect([unknown.statusCode, reason(unknown)]).toEqual([400, "campaign_template_unknown"]);
    expect((await preview(headers, "countdown", { images: { photo: 1 } })).statusCode).toBe(400);
    expect((await preview(asUser(await createUser()), "countdown")).statusCode).toBe(403);
    expect(server().jobs).toEqual([]);
  });
});
