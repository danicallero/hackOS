import "./env.js";
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { pool } from "../../src/db/pool.js";
import { truncateAll } from "../helpers.js";

/**
 * H26, H59. Editing a schedule item merges a partial patch over the stored
 * row: an absent field keeps its value, `null` clears the nullable ones, and
 * the linked activity mirrors the result.
 */

const HOUR = 3_600_000;
const starts = new Date(Date.UTC(2027, 2, 6, 10, 0, 0));
const ends = new Date(starts.getTime() + HOUR);

beforeEach(async () => {
  await truncateAll();
});
afterAll(async () => {
  const { stopQueues } = await import("../../src/lib/queues.js");
  const { closeValkey } = await import("../../src/lib/valkey.js");
  await stopQueues();
  await closeValkey();
  await pool.end();
});

async function schedule() {
  return import("../../src/modules/logistics/schedule.js");
}

async function seed(overrides: Record<string, unknown> = {}) {
  const { createScheduleItem } = await schedule();
  return createScheduleItem(null, {
    title: "Workshop",
    description: "Hands on",
    location: "Room 1",
    type: "talk",
    startsAt: starts,
    endsAt: ends,
    visibility: "shown",
    audiences: ["participant", "sponsor"],
    contactNote: "Ask Ana",
    notes: "Bring cables",
    ...overrides,
  });
}

async function patch(id: number, changes: Record<string, unknown>) {
  const { updateScheduleItem } = await schedule();
  return updateScheduleItem(null, id, changes);
}

async function activityOf(scheduleId: number) {
  const { rows } = await pool.query(
    `SELECT name, description, category, requires_scan FROM activities WHERE schedule_id = $1`,
    [scheduleId],
  );
  return rows[0];
}

describe("updating a schedule item (H26)", () => {
  it("keeps every field the patch does not mention", async () => {
    const item = await seed();
    const updated = await patch(item.id, { title: "Workshop 2" });
    expect(updated).toMatchObject({
      title: "Workshop 2",
      description: "Hands on",
      location: "Room 1",
      type: "talk",
      requiresScan: false,
      startsAt: starts.toISOString(),
      endsAt: ends.toISOString(),
      visibility: "shown",
      audiences: ["participant", "sponsor"],
      contactNote: "Ask Ana",
      notes: "Bring cables",
    });
  });

  it("sets and clears each nullable field independently", async () => {
    const item = await seed();
    const cleared = await patch(item.id, {
      description: null,
      location: null,
      contactNote: null,
      notes: null,
    });
    expect(cleared).toMatchObject({
      title: "Workshop",
      description: null,
      location: null,
      contactNote: null,
      notes: null,
    });
    const set = await patch(item.id, { location: "Room 2", notes: "Doors at 10" });
    expect(set).toMatchObject({
      description: null,
      location: "Room 2",
      contactNote: null,
      notes: "Doors at 10",
    });
  });

  it("makes a meal require scanning and keeps scanning on when the type is left alone", async () => {
    const item = await seed();
    const meal = await patch(item.id, { type: "meal" });
    expect(meal).toMatchObject({ type: "meal", requiresScan: true });
    expect(await activityOf(item.id)).toMatchObject({ category: "meal", requires_scan: true });
    const retitled = await patch(item.id, { title: "Lunch" });
    expect(retitled.requiresScan).toBe(true);
    const explicit = await patch(item.id, { type: "talk", requiresScan: true });
    expect(explicit).toMatchObject({ type: "talk", requiresScan: true });
    const off = await patch(item.id, { requiresScan: false });
    expect(off.requiresScan).toBe(false);
  });

  it("mirrors title, description and category onto the linked activity", async () => {
    const item = await seed();
    await patch(item.id, { title: "Keynote", description: null, type: "talk" });
    expect(await activityOf(item.id)).toEqual({
      name: "Keynote",
      description: null,
      category: "talk",
      requires_scan: false,
    });
  });

  it("validates the window against the stored times", async () => {
    const item = await seed();
    await expect(patch(item.id, { endsAt: starts })).rejects.toMatchObject({ statusCode: 400 });
    await expect(
      patch(item.id, { startsAt: new Date(ends.getTime() + HOUR) }),
    ).rejects.toMatchObject({ statusCode: 400 });
    const moved = await patch(item.id, {
      startsAt: new Date(starts.getTime() + HOUR),
      endsAt: new Date(ends.getTime() + 2 * HOUR),
    });
    expect(moved.endsAt).toBe(new Date(ends.getTime() + 2 * HOUR).toISOString());
  });

  it("will not require scanning for an item participants cannot see", async () => {
    const item = await seed({ audiences: ["sponsor"] });
    await expect(patch(item.id, { requiresScan: true })).rejects.toMatchObject({
      statusCode: 400,
    });
    await expect(patch(item.id, { type: "meal" })).rejects.toMatchObject({ statusCode: 400 });
    const widened = await patch(item.id, { type: "meal", audiences: ["participant"] });
    expect(widened).toMatchObject({ requiresScan: true, audiences: ["participant"] });
  });

  it("hides an item with no audience and clears a publish date that already passed", async () => {
    const item = await seed();
    const noAudience = await patch(item.id, { audiences: [] });
    expect(noAudience).toMatchObject({ visibility: "hidden", publishAt: null });

    const shown = await patch(item.id, { audiences: ["participant"], visibility: "shown" });
    expect(shown.visibility).toBe("shown");
    const past = new Date(Date.now() - HOUR);
    const hiddenPast = await patch(item.id, { visibility: "hidden", publishAt: past });
    expect(hiddenPast).toMatchObject({ visibility: "hidden", publishAt: null });
    const future = new Date(Date.now() + 24 * HOUR);
    const hiddenFuture = await patch(item.id, { publishAt: future });
    expect(hiddenFuture).toMatchObject({ visibility: "hidden", publishAt: future.toISOString() });
  });

  it("answers 404 for an item that does not exist", async () => {
    await expect(patch(999_999, { title: "x" })).rejects.toMatchObject({ statusCode: 404 });
  });

  it("audits the change with the stored values before and the merged values after", async () => {
    const item = await seed();
    await patch(item.id, { location: "Room 9" });
    const { rows } = await pool.query(
      `SELECT before, after FROM audit_log
        WHERE entity_type = 'schedule' AND action = 'update' AND entity_id = $1`,
      [String(item.id)],
    );
    expect(rows).toHaveLength(1);
    expect(rows[0].before).toMatchObject({ location: "Room 1", title: "Workshop" });
    expect(rows[0].after).toMatchObject({ location: "Room 9", title: "Workshop" });
  });
});
