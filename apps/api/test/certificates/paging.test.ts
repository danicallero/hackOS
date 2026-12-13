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

describe("roster filters, sort and counts", () => {
  async function presence(userId: number, hours: number) {
    await pool.query(
      `INSERT INTO time_logs (user_id, kind, scanned_at) VALUES
         ($1, 'in', now() - ($2 || ' hours')::interval - interval '1 hour'),
         ($1, 'out', now() - interval '1 hour')`,
      [userId, String(hours)],
    );
  }
  const names = (res: { json(): { items: { name: string }[] } }) =>
    res.json().items.map((p) => p.name);

  async function seedRoster() {
    await pool.query(`UPDATE certificate_settings SET min_hours = 10, min_review_hours = 5`);
    const udc = (await pool.query(`INSERT INTO universities (name) VALUES ('UDC') RETURNING id`))
      .rows[0].id as number;
    const usc = (await pool.query(`INSERT INTO universities (name) VALUES ('USC') RETURNING id`))
      .rows[0].id as number;
    const make = async (name: string, surname: string, uni: number, hours: number) => {
      const id = await createUser({ name });
      await pool.query(`UPDATE users SET surname = $2 WHERE id = $1`, [id, surname]);
      await admitParticipant(id);
      await setUserUniversity(id, uni);
      if (hours) await presence(id, hours);
      return id;
    };
    const approved = await make("Alba", "Zeta", udc, 12);
    const review = await make("Berta", "Yanez", usc, 6);
    const low = await make("Carla", "Xirimiri", udc, 2);
    const none = await make("Dana", "Wolf", usc, 0);
    return { udc, usc, approved, review, low, none };
  }

  it("filters by status with counts over the whole roster", async () => {
    await seedRoster();
    const url = "/api/certificates/participants?limit=10";
    const all = (await get(`${url}&status=all`)).json();
    expect(all.counts).toEqual({ review: 1, approved: 1, participated: 3, all: 2 + 4 });
    expect(all.total).toBe(6);
    expect(names(await get(`${url}&status=review`))).toEqual(["Berta"]);
    expect(names(await get(`${url}&status=approved`))).toEqual(["Alba"]);
    expect(names(await get(`${url}&status=participated`))).toEqual(["Carla", "Berta", "Alba"]);
    const review = (await get("/api/certificates/participants?status=review&limit=1")).json();
    expect(review.total).toBe(1);
    expect(review.counts.all).toBe(6);
  });

  it("combines university, search and status; counts ignore status only", async () => {
    const { udc } = await seedRoster();
    const res = (
      await get(`/api/certificates/participants?limit=10&universityId=${udc}&q=xiri&status=all`)
    ).json();
    expect(res.items.map((p: { name: string }) => p.name)).toEqual(["Carla"]);
    expect(res.total).toBe(1);
    expect(res.counts).toEqual({ review: 0, approved: 0, participated: 1, all: 1 });
    expect(res.universities.map((u: { name: string }) => u.name)).toEqual(["UDC", "USC"]);
    const byUniversity = (await get(`/api/certificates/participants?limit=10&q=usc`)).json();
    expect(byUniversity.items.map((p: { name: string }) => p.name).sort()).toEqual([
      "Berta",
      "Dana",
    ]);
    expect((await get(`/api/certificates/participants?q=zzz`)).json().items).toEqual([]);
  });

  it("sorts by every key with the roster order as tiebreaker, pages stay disjoint", async () => {
    await seedRoster();
    const sorted = async (sort: string, dir: string) =>
      names(
        await get(`/api/certificates/participants?status=participated&sort=${sort}&dir=${dir}`),
      );
    expect(await sorted("measured", "desc")).toEqual(["Alba", "Berta", "Carla"]);
    expect(await sorted("measured", "asc")).toEqual(["Carla", "Berta", "Alba"]);
    expect(await sorted("certified", "desc")).toEqual(["Alba", "Carla", "Berta"]);
    expect(await sorted("university", "asc")).toEqual(["Carla", "Alba", "Berta"]);
    expect(await sorted("name", "asc")).toEqual(["Carla", "Berta", "Alba"]);
    expect(await sorted("name", "desc")).toEqual(["Alba", "Berta", "Carla"]);
    const seen: string[] = [];
    for (const offset of [0, 1, 2]) {
      seen.push(
        ...names(
          await get(
            `/api/certificates/participants?limit=1&offset=${offset}&sort=measured&dir=desc&status=participated`,
          ),
        ),
      );
    }
    expect(seen).toEqual(["Alba", "Berta", "Carla"]);
  });

  it("finds a search match that sits beyond the first page", async () => {
    await seedRoster();
    for (let i = 0; i < 6; i++) {
      const id = await createUser({ name: `Filler${i}` });
      await pool.query(`UPDATE users SET surname = 'Aaa${i}' WHERE id = $1`, [id]);
      await admitParticipant(id);
    }
    const firstPage = (await get("/api/certificates/participants?limit=3&status=all")).json();
    expect(firstPage.items.map((p: { name: string }) => p.name)).not.toContain("Dana");
    const found = (await get("/api/certificates/participants?limit=3&status=all&q=wolf")).json();
    expect(names({ json: () => found })).toEqual(["Dana"]);
    expect(found.total).toBe(1);
    expect(found.counts.all).toBe(1);
  });

  it("rejects an unknown status or sort", async () => {
    expect((await get("/api/certificates/participants?status=nope")).statusCode).toBe(400);
    expect((await get("/api/certificates/participants?sort=nope")).statusCode).toBe(400);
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

  it("filters by search, status and guests, sorts, and keeps pages disjoint", async () => {
    await seedGuests(5);
    const url = "/api/certificates/issued";
    const first = (await get(`${url}?limit=10&sort=recipient&dir=asc`)).json();
    expect(first.items.map((c: { recipientName: string }) => c.recipientName)).toEqual([
      "Guest 0",
      "Guest 1",
      "Guest 2",
      "Guest 3",
      "Guest 4",
    ]);
    const desc = (await get(`${url}?limit=2&offset=2&sort=recipient&dir=desc`)).json();
    expect(desc.total).toBe(5);
    expect(desc.items.map((c: { recipientName: string }) => c.recipientName)).toEqual([
      "Guest 2",
      "Guest 1",
    ]);
    expect((await get(`${url}?limit=2&q=G%C3%9AEST`)).json().total).toBe(5);
    expect((await get(`${url}?limit=10&q=speaker%20talk`)).json().total).toBe(5);
    expect((await get(`${url}?limit=10&q=nobody`)).json().total).toBe(0);
    expect((await get(`${url}?limit=10&guestsOnly=true`)).json().total).toBe(5);
    const target = first.items[0].id;
    const revoke = await app.inject({
      method: "POST",
      url: `/api/certificates/${target}/revoke`,
      headers: { ...asUser(staff), "idempotency-key": "revoke-1" },
      payload: { reason: "test" },
    });
    expect(revoke.statusCode, revoke.body).toBe(200);
    expect((await get(`${url}?limit=10&status=revoked`)).json().total).toBe(1);
    expect((await get(`${url}?limit=10&status=valid`)).json().total).toBe(4);
    expect((await get(`${url}?status=valid`)).json().items).toHaveLength(4);
    const oldest = (await get(`${url}?limit=10&sort=issued&dir=asc`)).json();
    const newest = (await get(`${url}?limit=10&sort=issued&dir=desc`)).json();
    expect(oldest.items.map((c: { id: number }) => c.id)).toEqual(
      newest.items.map((c: { id: number }) => c.id).reverse(),
    );
  });
});
