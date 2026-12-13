import "./env.js";
import { CAPABILITIES } from "@hackos/shared/capabilities";
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import type { App } from "../../src/app.js";
import { pool } from "../../src/db/pool.js";
import {
  asUser,
  buildTestApp,
  createUser,
  createUserWithCapabilities,
  setUserUniversity,
  truncateAll,
} from "../helpers.js";
import { admitParticipant } from "../projects/fixtures.js";

/** #1083: opt-in pagination of the review roster and the issued register. */
let app: App;
let staff: number;

beforeEach(async () => {
  await truncateAll();
  app ??= await buildTestApp();
  await pool.query(
    `INSERT INTO event_config (id, name, venue_name, event_starts_at, event_ends_at)
     VALUES (1, 'HackUDC', 'Facultad de Informática', '2026-02-27T09:00:00Z', '2026-03-01T17:00:00Z')
     ON CONFLICT (id) DO UPDATE SET name = 'HackUDC', venue_name = 'Facultad de Informática',
       event_starts_at = '2026-02-27T09:00:00Z', event_ends_at = '2026-03-01T17:00:00Z'`,
  );
  staff = await createUserWithCapabilities([CAPABILITIES.PRESENCE_MANAGE]);
  await admitParticipant(await createUser({ name: "Baseline" }));
});

afterAll(async () => {
  await app?.close();
  const { stopQueues } = await import("../../src/lib/queues.js");
  const { closeValkey } = await import("../../src/lib/valkey.js");
  await stopQueues();
  await closeValkey();
  await pool.end();
});

// The staff account and the baseline attendee also hold event access.
const BASELINE = 2;
const get = (url: string) => app.inject({ method: "GET", url, headers: asUser(staff) });

describe("participants roster", () => {
  async function seed(count: number) {
    const uni = await pool.query(`INSERT INTO universities (name) VALUES ('UDC') RETURNING id`);
    const other = await pool.query(`INSERT INTO universities (name) VALUES ('USC') RETURNING id`);
    const ids: number[] = [];
    for (let i = 0; i < count; i++) {
      const id = await createUser({ name: `Person${i}` });
      await admitParticipant(id);
      await setUserUniversity(id, i % 2 === 0 ? uni.rows[0].id : other.rows[0].id);
      ids.push(id);
    }
    return { udc: uni.rows[0].id as number };
  }

  it("answers the unpaged request exactly as before, without total", async () => {
    await seed(5);
    const res = await get("/api/certificates/participants");
    expect(res.statusCode).toBe(200);
    expect(Object.keys(res.json())).toEqual(["items"]);
    expect(res.json().items).toHaveLength(5 + BASELINE);
  });

  it("pages without overlap, covers everyone and reports the total", async () => {
    await seed(7);
    const all = (await get("/api/certificates/participants")).json().items;
    const seen: number[] = [];
    for (const offset of [0, 3, 6, 9]) {
      const page = (await get(`/api/certificates/participants?limit=3&offset=${offset}`)).json();
      expect(page.total).toBe(7 + BASELINE);
      seen.push(...page.items.map((p: { userId: number }) => p.userId));
    }
    expect(seen).toEqual(all.map((p: { userId: number }) => p.userId));
    expect(new Set(seen).size).toBe(7 + BASELINE);
  });

  it("applies the university filter before counting and slicing", async () => {
    const { udc } = await seed(7);
    const page = (
      await get(`/api/certificates/participants?universityId=${udc}&limit=2&offset=2`)
    ).json();
    expect(page.total).toBe(4);
    expect(page.items).toHaveLength(2);
    expect(page.items.every((p: { universityId: number }) => p.universityId === udc)).toBe(true);
  });

  it("rejects an out-of-range limit", async () => {
    expect((await get("/api/certificates/participants?limit=201")).statusCode).toBe(400);
    expect((await get("/api/certificates/participants?limit=0")).statusCode).toBe(400);
  });
});

describe("issued register", () => {
  async function seedGuests(count: number) {
    const tr = (value: string) => ({ es: value, gl: value, en: value });
    const type = await app.inject({
      method: "POST",
      url: "/api/certificates/types",
      headers: asUser(staff),
      payload: {
        name: tr("Speaker"),
        title: tr("Speaker certificate"),
        body: tr("{recipient} gave {activity} at {event}."),
        enabled: true,
        attendancePolicy: false,
        selfService: false,
        audienceRoleIds: null,
        allowGuests: true,
        identityPolicy: "optional",
        requiresActivity: true,
        requiresEventEnd: false,
        demoRequirement: "none",
        demoChallengeId: null,
        exemptRoleIds: null,
      },
    });
    expect(type.statusCode, type.body).toBe(200);
    for (let i = 0; i < count; i++) {
      const res = await app.inject({
        method: "POST",
        url: "/api/certificates/issue",
        headers: asUser(staff),
        payload: {
          typeId: type.json().id,
          locale: "en",
          guestName: `Guest ${i}`,
          activityName: "Talk",
          includeIdentification: false,
        },
      });
      expect(res.statusCode, res.body).toBe(200);
    }
  }

  it("keeps the unpaged shape and pages the same ordering with a total", async () => {
    await seedGuests(5);
    const unpaged = (await get("/api/certificates/issued")).json();
    expect(Object.keys(unpaged)).toEqual(["items"]);
    expect(unpaged.items).toHaveLength(5);
    const seen: number[] = [];
    for (const offset of [0, 2, 4]) {
      const page = (await get(`/api/certificates/issued?limit=2&offset=${offset}`)).json();
      expect(page.total).toBe(5);
      seen.push(...page.items.map((c: { id: number }) => c.id));
    }
    expect(seen).toEqual(unpaged.items.map((c: { id: number }) => c.id));
  });
});
