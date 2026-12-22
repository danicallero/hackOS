import "./env.js";
import { CAPABILITIES } from "@hackos/shared/capabilities";
import { beforeEach, describe, expect, it } from "vitest";
import type { App } from "../../src/app.js";
import { pool } from "../../src/db/pool.js";
import {
  assignRole,
  asUser,
  createRole,
  createUser,
  createUserWithCapabilities,
  useTestApp,
} from "../helpers.js";
import { seedEventConfig } from "../rsvp-helpers.js";

type Row = { userId?: number; id?: number; photoUrl: string | null };

const PHOTO = "a".repeat(32);

const getApp = useTestApp();
let app: App;
let enterpriseId: number;
let rep: number;
let sharing: number;
let keeping: number;
let withoutPhoto: number;

const photoOf = (userId: number) => `/api/users/${userId}/photo?v=${PHOTO.slice(0, 12)}`;

async function member(photo: "shared" | "private" | "none") {
  const userId = await createUser();
  await assignRole(userId, await createRole([], { eventAccess: true }));
  await pool.query(`INSERT INTO sponsors (enterprise_id, user_id) VALUES ($1, $2)`, [
    enterpriseId,
    userId,
  ]);
  await pool.query(`UPDATE users SET food_intolerance_notes = 'No nuts' WHERE id = $1`, [userId]);
  if (photo !== "none")
    await pool.query(`UPDATE users SET photo_key = $2, photo_updated_at = now() WHERE id = $1`, [
      userId,
      `profiles/${userId}/photo/${PHOTO}.png`,
    ]);
  await pool.query(
    `INSERT INTO user_public_profiles (user_id, directory_visible, show_photo, consented_at)
     VALUES ($1, true, $2, now())
     ON CONFLICT (user_id) DO UPDATE SET directory_visible = true, show_photo = $2`,
    [userId, photo === "shared"],
  );
  return userId;
}

beforeEach(async () => {
  app = await getApp();
  await seedEventConfig(pool);
  const { rows } = await pool.query(
    `INSERT INTO enterprises (name, visibility) VALUES ('Acme', 'visible') RETURNING id`,
  );
  enterpriseId = Number(rows[0].id);
  rep = await member("private");
  sharing = await member("shared");
  keeping = await member("private");
  withoutPhoto = await member("none");
});

async function photos(viewer: number, url: string, rowsOf: (body: never) => Row[]) {
  const res = await app.inject({ url, headers: asUser(viewer) });
  expect(res.statusCode, res.body).toBe(200);
  return new Map(rowsOf(res.json() as never).map((row) => [row.userId ?? row.id, row.photoUrl]));
}

const judges = (viewer: number) =>
  photos(
    viewer,
    `/api/enterprises/${enterpriseId}/judges`,
    (body: { judges: Row[] }) => body.judges,
  );

describe("photos in people lists (H43, H46)", () => {
  it("links every member's photo for staff who may read them", async () => {
    const staff = await createUserWithCapabilities([
      CAPABILITIES.SPONSORS_MANAGE,
      CAPABILITIES.USERS_READ,
    ]);
    const seen = await judges(staff);
    expect(seen.get(sharing)).toBe(photoOf(sharing));
    expect(seen.get(keeping)).toBe(photoOf(keeping));
    expect(seen.get(withoutPhoto)).toBeNull();
  });

  it("links only shared photos and their own to a representative or a manager without user access", async () => {
    const manager = await createUserWithCapabilities([CAPABILITIES.SPONSORS_MANAGE]);
    for (const viewer of [rep, manager]) {
      const seen = await judges(viewer);
      expect(seen.get(sharing)).toBe(photoOf(sharing));
      expect(seen.get(keeping)).toBeNull();
      expect(seen.get(rep)).toBe(viewer === rep ? photoOf(rep) : null);
    }
  });

  it("links nobody else's photo while the company is hidden", async () => {
    await pool.query(`UPDATE enterprises SET visibility = 'hidden' WHERE id = $1`, [enterpriseId]);
    const seen = await judges(rep);
    expect(seen.get(sharing)).toBeNull();
    expect(seen.get(rep)).toBe(photoOf(rep));
  });

  it("applies the same rule to company RSVPs and dietary entries", async () => {
    const caterer = await createUserWithCapabilities([CAPABILITIES.MEAL_PLANS_EXPORT]);
    const lists = [
      await photos(
        rep,
        `/api/enterprises/${enterpriseId}/rsvps`,
        (body: { members: Row[] }) => body.members,
      ),
      await photos(caterer, "/api/logistics/dietary", (body: { entries: Row[] }) => body.entries),
    ];
    for (const seen of lists) {
      expect(seen.get(sharing)).toBe(photoOf(sharing));
      expect(seen.get(keeping)).toBeNull();
    }
  });

  it("links photos in the logistics and schedule lists", async () => {
    const staff = await createUserWithCapabilities([
      CAPABILITIES.LOGISTICS_STATS,
      CAPABILITIES.SCHEDULE_MANAGE,
    ]);
    const schedule = await pool.query(
      `INSERT INTO schedule (title, starts_at, ends_at, visibility)
       VALUES ('Talk', now() + interval '3 days', now() + interval '73 hours', 'shown') RETURNING id`,
    );
    const activity = await pool.query(
      `INSERT INTO activities (schedule_id, name, category) VALUES ($1, 'Talk', 'talk') RETURNING id`,
      [schedule.rows[0].id],
    );
    await pool.query(
      `INSERT INTO activity_rsvp_settings (activity_id, event_key, enabled, kinds)
       VALUES ($1, 'default', true, '{sponsor}')`,
      [activity.rows[0].id],
    );
    const lists = [
      await photos(staff, "/api/logistics/people", (body: { items: Row[] }) => body.items),
      await photos(staff, "/api/logistics/rsvps/people", (body: { people: Row[] }) => body.people),
      await photos(
        staff,
        "/api/logistics/rsvps/enterprises",
        (body: { enterprises: { members: Row[] }[] }) =>
          body.enterprises.flatMap((enterprise) => enterprise.members),
      ),
      await photos(
        staff,
        "/api/schedule/owner-candidates?q=test.local&limit=50",
        (body: { users: Row[] }) => body.users,
      ),
    ];
    for (const seen of lists) {
      expect(seen.get(keeping)).toBe(photoOf(keeping));
      expect(seen.get(withoutPhoto)).toBeNull();
    }
  });
});
