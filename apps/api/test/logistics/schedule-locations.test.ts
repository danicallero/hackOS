import "./env.js";
import { CAPABILITIES } from "@hackos/shared/capabilities";
import { beforeEach, describe, expect, it } from "vitest";
import type { App } from "../../src/app.js";
import { pool } from "../../src/db/pool.js";
import { asUser, createUserWithCapabilities, useTestApp } from "../helpers.js";

/** H48, H50 */

const getApp = useTestApp();
let app: App;
let staff: number;

beforeEach(async () => {
  app = await getApp();
  staff = await createUserWithCapabilities([CAPABILITIES.SCHEDULE_MANAGE]);
});

const send = (method: "GET" | "POST" | "PATCH", url: string, payload?: object) =>
  app.inject({ method, url, headers: asUser(staff), payload });

const create = (place: object) =>
  send("POST", "/api/schedule", {
    title: "Talk",
    type: "talk",
    startsAt: "2027-02-19T10:00:00Z",
    endsAt: "2027-02-19T11:00:00Z",
    visibility: "shown",
    ...place,
  });

const HALL = { en: "Main hall", es: "Salón de actos", gl: "Salón de actos" };

describe("activity locations per language", () => {
  it("stores every language and mirrors the first one for older clients", async () => {
    const created = await create({ locationI18n: { ...HALL, en: "" } });
    expect(created.statusCode).toBe(201);
    expect(created.json()).toMatchObject({
      location: "Salón de actos",
      locationI18n: { ...HALL, en: "" },
    });
    const agenda = await app.inject({ method: "GET", url: "/api/public/activities" });
    expect(agenda.json().items).toEqual([
      expect.objectContaining({ location: "Salón de actos", locationI18n: { ...HALL, en: "" } }),
    ]);
  });

  it("drops the translations when a client moves the activity with one text", async () => {
    const { id } = (await create({ locationI18n: HALL })).json();
    const kept = await send("PATCH", `/api/schedule/${id}`, { location: "Main hall" });
    expect(kept.json().locationI18n).toEqual(HALL);
    const retitled = await send("PATCH", `/api/schedule/${id}`, { title: "Other" });
    expect(retitled.json().locationI18n).toEqual(HALL);
    const moved = await send("PATCH", `/api/schedule/${id}`, { location: "Room 2" });
    expect(moved.json()).toMatchObject({ location: "Room 2", locationI18n: null });
  });

  it("clears the location when every language is blank", async () => {
    const { id } = (await create({ locationI18n: HALL })).json();
    const cleared = await send("PATCH", `/api/schedule/${id}`, {
      locationI18n: { en: "", es: " ", gl: "" },
    });
    expect(cleared.json()).toMatchObject({ location: null, locationI18n: null });
  });

  it("refuses a location over the limit", async () => {
    const res = await create({ locationI18n: { ...HALL, gl: "x".repeat(301) } });
    expect(res.statusCode).toBe(400);
  });

  it("reviews the location with the activity's other texts and audits it", async () => {
    const { id } = (await create({ location: "Main hall", titleLanguage: "en" })).json();
    const approved = await send("POST", "/api/translations/approve", {
      type: "schedule",
      id: String(id),
      changes: [
        {
          field: "location",
          source: "en",
          sourceText: "Main hall",
          target: "es",
          previousText: "",
          targetText: "Salón de actos",
        },
      ],
    });
    expect(approved.statusCode).toBe(200);
    const { rows } = await pool.query(
      `SELECT location, location_i18n FROM schedule WHERE id = $1`,
      [id],
    );
    expect(rows[0]).toEqual({
      location: "Main hall",
      location_i18n: { en: "Main hall", es: "Salón de actos", gl: "" },
    });
    const { rows: log } = await pool.query(
      `SELECT after FROM audit_log WHERE entity_type = 'schedule' AND entity_id = $1
        ORDER BY id DESC LIMIT 1`,
      [String(id)],
    );
    expect(log[0].after.locationI18n.es).toBe("Salón de actos");
  });
});
