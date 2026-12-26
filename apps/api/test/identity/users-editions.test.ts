import "./env.js";
import { describe, expect, it } from "vitest";
import { pool } from "../../src/db/pool.js";
import { scoped, setup } from "../edition-fixtures.js";
import { createUser, ensureApplicationFormVersion, useTestApp } from "../helpers.js";

/** H7, H22; docs/multi-edition-plan.md */
const getApp = useTestApp();

async function respond(userId: number, eventKey: string, status: string) {
  const { rows } = await pool.query(
    `INSERT INTO applications (name, template, event_key) VALUES ($1, '[]'::jsonb, $1) RETURNING id`,
    [eventKey],
  );
  await pool.query(
    `INSERT INTO application_responses (user_id, application_id, application_form_version_id, status)
     VALUES ($1, $2, $3, $4)`,
    [userId, rows[0].id, await ensureApplicationFormVersion(rows[0].id), status],
  );
}

async function read(admin: number, person: number, edition?: string) {
  const app = await getApp();
  const get = async (url: string) =>
    (await app.inject({ method: "GET", url, headers: scoped(admin, edition) })).json();
  const { users } = await get("/api/users?limit=200");
  return {
    row: users.find((user: { id: number }) => user.id === person),
    card: await get(`/api/users/${person}/card`),
  };
}

describe("people per edition", () => {
  it("shows the application status of the viewed edition only", async () => {
    const { admin } = await setup();
    const person = await createUser();
    await respond(person, "e2", "confirmed");
    await respond(person, "e2026", "review");

    const current = await read(admin, person);
    expect(current.row).toMatchObject({ applicationStatus: "review", confirmedSpot: false });
    expect(current.card.confirmedSpot).toBe(false);

    const past = await read(admin, person, "e2");
    expect(past.row).toMatchObject({ applicationStatus: "confirmed", confirmedSpot: true });
    expect(past.card.confirmedSpot).toBe(true);
  });

  it("shows a badge only in the edition it was given in (H22)", async () => {
    const { admin } = await setup();
    const person = await createUser();
    await pool.query(`UPDATE users SET badge_id = '04A1B2C3D4E5F6' WHERE id = $1`, [person]);
    await pool.query(`UPDATE users SET badge_event_key = 'e2' WHERE id = $1`, [person]);
    const current = await read(admin, person);
    expect([current.row.badgeId, current.card.badgeId]).toEqual([null, null]);
    const past = await read(admin, person, "e2");
    expect([past.row.badgeId, past.card.badgeId]).toEqual(["04A1B2C3D4E5F6", "04A1B2C3D4E5F6"]);
  });

  it("shows only a confirmed place as a confirmed spot (H15)", async () => {
    const { admin } = await setup();
    const person = await createUser();
    await respond(person, "e2026", "accepted");
    const { row, card } = await read(admin, person);
    expect(row).toMatchObject({ applicationStatus: "accepted", confirmedSpot: false });
    expect(card.confirmedSpot).toBe(false);
  });
});
