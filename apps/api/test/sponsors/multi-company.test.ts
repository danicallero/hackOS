import "./env.js";
import { CAPABILITIES } from "@hackos/shared/capabilities";
import { describe, expect, it } from "vitest";
import { pool } from "../../src/db/pool.js";
import { asUser, createUser, createUserWithCapabilities, useTestApp } from "../helpers.js";

/** H44, H68, H72: one person represents several companies and acts for each. */

const getApp = useTestApp();

type Method = "GET" | "POST" | "PATCH";

async function call(as: number, method: Method, url: string, payload?: object) {
  const app = await getApp();
  return app.inject({
    method,
    url,
    headers: asUser(as),
    ...(payload === undefined ? {} : { payload }),
  });
}

async function company(name: string, ...reps: number[]) {
  const { rows } = await pool.query<{ id: number }>(
    `INSERT INTO enterprises (name, visibility) VALUES ($1, 'visible') RETURNING id`,
    [name],
  );
  const id = Number(rows[0]!.id);
  for (const rep of reps)
    await pool.query(`INSERT INTO sponsors (enterprise_id, user_id) VALUES ($1, $2)`, [id, rep]);
  return id;
}

async function sponsorSlot(manager: number, hour: number) {
  const res = await call(manager, "POST", "/api/schedule", {
    title: "Sponsor talk",
    type: "talk",
    location: "Aula 1",
    visibility: "shown",
    audiences: [],
    sponsorSlot: true,
    startsAt: `2030-05-01T${hour}:00:00.000Z`,
    endsAt: `2030-05-01T${hour + 1}:00:00.000Z`,
  });
  expect(res.statusCode).toBe(201);
  return res.json().id as number;
}

describe("a representative of two companies (H44, H68, H72)", () => {
  it("lists both companies and nobody else's", async () => {
    const both = await createUser();
    const single = await createUser();
    const outsider = await createUser();
    const orbital = await company("Orbital", both, single);
    const faro = await company("Faro", both);
    await company("Elsewhere", outsider);

    const mine = await call(both, "GET", "/api/enterprises/mine");
    expect(mine.statusCode).toBe(200);
    expect(mine.json().enterprises.map((e: { id: number }) => e.id)).toEqual([faro, orbital]);
    expect(
      (await call(single, "GET", "/api/enterprises/mine"))
        .json()
        .enterprises.map((e: { id: number }) => e.id),
    ).toEqual([orbital]);
    expect((await call(await createUser(), "GET", "/api/enterprises/mine")).json()).toEqual({
      enterprises: [],
    });
  });

  it("reads and writes each company's profile, merch, RSVPs and talks, and none beyond them", async () => {
    const manager = await createUserWithCapabilities([CAPABILITIES.SCHEDULE_MANAGE]);
    const both = await createUser();
    const orbital = await company("Orbital", both);
    const faro = await company("Faro", both);
    const elsewhere = await company("Elsewhere", await createUser());
    const firstHour = await sponsorSlot(manager, 10);
    const secondHour = await sponsorSlot(manager, 12);
    const merch = { location: "totebag", item: "Stickers", observations: "Two boxes" };

    for (const [id, hour] of [
      [orbital, firstHour],
      [faro, secondHour],
    ] as const) {
      const base = `/api/enterprises/${id}`;
      expect((await call(both, "PATCH", base, { description: "Ours" })).statusCode).toBe(200);
      expect((await call(both, "POST", `${base}/merch`, merch)).statusCode).toBe(201);
      const rsvps = await call(both, "GET", `${base}/rsvps`);
      expect(rsvps.statusCode).toBe(200);
      expect(rsvps.json().members.map((m: { userId: number }) => m.userId)).toEqual([both]);
      const talk = await call(both, "POST", `${base}/activities`, {
        title: `Talk for ${id}`,
        description: null,
        type: "talk",
        guestSpeakers: [],
      });
      expect(talk.statusCode).toBe(200);
      expect(
        (await call(both, "POST", `${base}/slots/${hour}/claim`, { activityId: talk.json().id }))
          .statusCode,
      ).toBe(200);
      const slots = await call(both, "GET", `${base}/slots`);
      expect(slots.statusCode).toBe(200);
      const held = slots.json().slots.find((s: { id: number }) => s.id === hour);
      expect(held.claimedBy.id).toBe(id);
    }

    const listed = await call(both, "GET", "/api/sponsor-merch");
    expect(
      listed
        .json()
        .enterprises.map((e: { id: number }) => e.id)
        .sort(),
    ).toEqual([orbital, faro].sort());
    expect(listed.json().items).toHaveLength(2);

    const foreign = `/api/enterprises/${elsewhere}`;
    expect((await call(both, "PATCH", foreign, { description: "Not ours" })).statusCode).toBe(403);
    expect((await call(both, "POST", `${foreign}/merch`, merch)).statusCode).toBe(403);
    expect((await call(both, "GET", `${foreign}/rsvps`)).statusCode).toBe(403);
    expect((await call(both, "GET", `${foreign}/slots`)).statusCode).toBe(403);
    expect(
      (
        await call(both, "POST", `${foreign}/activities`, {
          title: "Not ours",
          description: null,
          type: "talk",
          guestSpeakers: [],
        })
      ).statusCode,
    ).toBe(403);
  });
});
