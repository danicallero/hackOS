import "./env.js";
import { CAPABILITIES } from "@hackos/shared/capabilities";
import { ROLE_AUDIENCES_HEADER } from "@hackos/shared/schedule-form";
import { describe, expect, it } from "vitest";
import { pool } from "../../src/db/pool.js";
import { asUser, createUserWithCapabilities, useTestApp } from "../helpers.js";

/** H59: apps installed before role audiences keep working against this API. */

const getApp = useTestApp();

const window = { startsAt: "2030-05-01T10:00:00.000Z", endsAt: "2030-05-01T11:00:00.000Z" };
const installedApp = { "x-hackos-build": "100", "x-hackos-platform": "ios" };

async function sponsorTag(): Promise<string> {
  const { rows } = await pool.query(
    `INSERT INTO roles (name, seed_key, is_seeded, is_visible, position)
     VALUES ('Partners', 'sponsor', true, true, 900) RETURNING id`,
  );
  return `role:${rows[0].id}`;
}

describe("schedule audiences for installed apps", () => {
  it("translates what they send and what they read, and nothing for current clients", async () => {
    const a = await getApp();
    const manager = await createUserWithCapabilities([CAPABILITIES.SCHEDULE_MANAGE]);
    const sponsor = await sponsorTag();
    const legacy = { ...asUser(manager), ...installedApp };
    const create = (title: string, audiences: string[]) =>
      a.inject({
        method: "POST",
        url: "/api/schedule",
        headers: legacy,
        payload: { title, ...window, visibility: "shown", audiences },
      });

    const everyone = await create("Open", ["participant"]);
    expect(everyone.statusCode).toBe(201);
    expect(everyone.json().audiences).toEqual(["participant"]);
    const sponsors = await create("Sponsors", ["sponsor"]);
    expect(sponsors.json().audiences).toEqual(["sponsor"]);

    const read = async (headers: Record<string, string>) => {
      const res = await a.inject({ method: "GET", url: "/api/public/activities", headers });
      return Object.fromEntries(
        res.json().items.map((i: { title: string; audiences: string[] }) => [i.title, i.audiences]),
      );
    };
    expect(await read(legacy)).toEqual({ Open: ["participant"], Sponsors: ["sponsor"] });
    // The cached feed is not rewritten for the next caller.
    expect(await read({ ...legacy, [ROLE_AUDIENCES_HEADER]: "1" })).toEqual({
      Open: [],
      Sponsors: [sponsor],
    });
    expect(await read(asUser(manager))).toEqual({ Open: [], Sponsors: [sponsor] });

    const patched = await a.inject({
      method: "PATCH",
      url: `/api/schedule/${sponsors.json().id}`,
      headers: legacy,
      payload: { audiences: ["participant", "sponsor"] },
    });
    expect(patched.statusCode).toBe(200);
    const { rows } = await pool.query(`SELECT audiences FROM schedule WHERE id = $1`, [
      sponsors.json().id,
    ]);
    expect(rows[0].audiences).toEqual([]);
  });

  it("rejects an audience whose role is gone instead of opening the item to everyone", async () => {
    const a = await getApp();
    const manager = await createUserWithCapabilities([CAPABILITIES.SCHEDULE_MANAGE]);
    await pool.query(`UPDATE roles SET deleted_at = now() WHERE seed_key = 'mentor'`);
    const res = await a.inject({
      method: "POST",
      url: "/api/schedule",
      headers: asUser(manager),
      payload: { title: "Mentors", ...window, audiences: ["mentor"] },
    });
    expect(res.statusCode).toBe(400);
  });
});
