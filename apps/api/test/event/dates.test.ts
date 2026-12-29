import "./env.js";
import { CAPABILITIES } from "@hackos/shared/capabilities";
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { pool } from "../../src/db/pool.js";
import { asUser, createUserWithCapabilities, useTestApp } from "../helpers.js";

/** H11, H17, H24, H39, H47, H52 */

const getApp = useTestApp();
const ALL = [
  CAPABILITIES.EVENT_MANAGE,
  CAPABILITIES.PRESENCE_MANAGE,
  CAPABILITIES.QUEUE_ADMIN,
  CAPABILITIES.APPLICATIONS_MANAGE,
];
const IN_ORDER = {
  eventStartsAt: "2027-02-26T16:00:00.000Z",
  hackingStartsAt: "2027-02-26T20:00:00.000Z",
  hackingEndsAt: "2027-02-28T08:00:00.000Z",
  judgingStartsAt: "2027-02-28T09:00:00.000Z",
  judgingEndsAt: "2027-02-28T12:30:00.000Z",
  eventEndsAt: "2027-02-28T17:00:00.000Z",
};
const WINDOW = { openAt: "2026-12-01T09:00:00.000Z", closeAt: "2027-01-31T22:59:00.000Z" };

let formId: number;

beforeEach(async () => {
  const { rows } = await pool.query(
    "INSERT INTO applications (name, template) VALUES ('Participantes', '[]'::jsonb) RETURNING id",
  );
  formId = rows[0].id;
  await clearJudgingWindow();
});

afterAll(clearJudgingWindow);

async function clearJudgingWindow() {
  await pool.query("UPDATE queue_settings SET schedule_start_at = NULL, schedule_end_at = NULL");
}

async function patch(
  userId: number,
  payload: Record<string, unknown>,
  headers: Record<string, string> = {},
) {
  const app = await getApp();
  return app.inject({
    method: "PATCH",
    url: "/api/event/dates",
    headers: { ...asUser(userId), ...headers },
    payload,
  });
}

async function read(userId: number) {
  const app = await getApp();
  return app.inject({ method: "GET", url: "/api/event/dates", headers: asUser(userId) });
}

async function audited() {
  const { rows } = await pool.query(
    `SELECT entity_type FROM audit_log
      WHERE entity_type IN ('event_config', 'queue_settings', 'application') ORDER BY id`,
  );
  return rows.map((row) => row.entity_type);
}

describe("event dates (H17, H39, H47)", () => {
  it("saves the event, judging and application dates together and audits each owner (H53)", async () => {
    const manager = await createUserWithCapabilities(ALL);
    const res = await patch(manager, { ...IN_ORDER, applications: [{ id: formId, ...WINDOW }] });
    expect(res.statusCode).toBe(200);
    expect(res.json()).toMatchObject({
      ...IN_ORDER,
      projectDraftsOpenAt: null,
      projectSubmissionsCloseAt: null,
      helpersStartAt: null,
      helpersEndAt: null,
      applications: [{ id: formId, name: "Participantes", ...WINDOW }],
    });
    expect((await read(manager)).json()).toEqual(res.json());
    expect(await audited()).toEqual(["event_config", "queue_settings", "application"]);
  });

  it("stores nothing when the last resource is refused", async () => {
    const manager = await createUserWithCapabilities(ALL);
    const refused = await patch(manager, {
      ...IN_ORDER,
      applications: [{ id: formId, openAt: WINDOW.closeAt, closeAt: WINDOW.openAt }],
    });
    expect(refused.statusCode).toBe(400);
    expect(refused.json().error.details).toEqual({ applicationId: formId });
    expect(
      (await patch(manager, { ...IN_ORDER, applications: [{ id: 999_999 }] })).statusCode,
    ).toBe(404);

    expect((await read(manager)).json()).toMatchObject({
      eventStartsAt: null,
      judgingStartsAt: null,
      applications: [{ openAt: null, closeAt: null }],
    });
    expect(await audited()).toEqual([]);
  });

  it("stores the support team's own dates and goes back to following the hacking (H62)", async () => {
    const manager = await createUserWithCapabilities(ALL);
    await patch(manager, IN_ORDER);
    const own = {
      helpersStartAt: "2027-02-26T18:00:00.000Z",
      helpersEndAt: "2027-02-28T07:00:00.000Z",
    };
    expect((await patch(manager, own)).json()).toMatchObject({ ...IN_ORDER, ...own });
    const cleared = { helpersStartAt: null, helpersEndAt: null };
    expect((await patch(manager, cleared)).json()).toMatchObject(cleared);
  });

  it("keeps omitted dates and clears the ones sent as null", async () => {
    const manager = await createUserWithCapabilities(ALL);
    await patch(manager, IN_ORDER);
    const res = await patch(manager, { eventEndsAt: null });
    expect(res.json()).toMatchObject({ ...IN_ORDER, eventEndsAt: null });
  });

  it.each([
    ["eventStartsAt", "eventEndsAt", { eventEndsAt: "2027-02-26T15:00:00Z" }],
    ["hackingStartsAt", "hackingEndsAt", { hackingEndsAt: "2027-02-26T20:00:00Z" }],
    ["judgingStartsAt", "judgingEndsAt", { judgingStartsAt: "2027-02-28T13:00:00Z" }],
    [
      "projectDraftsOpenAt",
      "projectSubmissionsCloseAt",
      { projectSubmissionsCloseAt: "2027-02-26T19:00:00Z" },
    ],
    ["helpersStartAt", "helpersEndAt", { helpersEndAt: "2027-02-26T19:00:00Z" }],
  ])("refuses %s after %s, naming the pair", async (earlier, later, change) => {
    const manager = await createUserWithCapabilities(ALL);
    await patch(manager, IN_ORDER);
    const res = await patch(manager, change);
    expect(res.statusCode).toBe(400);
    expect(res.json().error.details).toEqual({ earlier, later });
    expect((await read(manager)).json()).toMatchObject(IN_ORDER);
  });

  it("refuses to move the event start before its scheduled email (H52)", async () => {
    const manager = await createUserWithCapabilities(ALL);
    const day = 86_400_000;
    const at = (days: number) => new Date(Date.now() + days * day).toISOString();
    await pool.query(
      "UPDATE editions SET name = 'Ejemplo', name_is_placeholder = false WHERE is_current",
    );
    const scheduled = await patch(manager, {
      eventStartsAt: at(30),
      eventReminderScheduledAt: at(29),
    });
    expect(scheduled.json().eventReminder).toMatchObject({ status: "scheduled" });
    const res = await patch(manager, { eventStartsAt: at(28) });
    expect(res.statusCode).toBe(400);
    expect(res.json().error.details).toEqual({
      earlier: "eventReminderScheduledAt",
      later: "eventStartsAt",
    });
  });

  it("lets other dates be saved while an older order stays broken (H8)", async () => {
    const queueAdmin = await createUserWithCapabilities([CAPABILITIES.QUEUE_ADMIN]);
    await pool.query(
      `UPDATE editions
          SET hacking_starts_at = '2027-02-26T20:00Z', hacking_ends_at = '2027-02-28T08:00Z',
              project_submissions_close_at = '2027-02-25T08:00Z'
        WHERE is_current`,
    );
    const { judgingStartsAt, judgingEndsAt } = IN_ORDER;
    expect((await patch(queueAdmin, { judgingStartsAt, judgingEndsAt })).statusCode).toBe(200);
  });
});

describe("event dates access (H8)", () => {
  it("requires each field owner's capability and saves nothing otherwise", async () => {
    const eventManager = await createUserWithCapabilities([CAPABILITIES.EVENT_MANAGE]);
    const res = await patch(eventManager, {
      ...IN_ORDER,
      presenceAutoEntryAt: IN_ORDER.eventStartsAt,
      applications: [{ id: formId, ...WINDOW }],
    });
    expect(res.statusCode).toBe(403);
    const { missing } = res.json().error.details;
    expect(missing.map((entry: { field: string }) => entry.field).sort()).toEqual([
      "applications",
      "judgingEndsAt",
      "judgingStartsAt",
      "presenceAutoEntryAt",
    ]);
    expect((await read(eventManager)).json()).toMatchObject({
      eventStartsAt: null,
      applications: [],
    });
  });

  it("is closed to anyone without a date to manage", async () => {
    const venue = await createUserWithCapabilities([CAPABILITIES.VENUE_MANAGE]);
    expect((await read(venue)).statusCode).toBe(403);
    expect((await patch(venue, {})).statusCode).toBe(403);
  });
});

describe("event dates retries (H53)", () => {
  it("replays a repeated save and audits it once", async () => {
    const manager = await createUserWithCapabilities(ALL);
    const headers = { "idempotency-key": "dates-save-1" };
    const first = await patch(manager, IN_ORDER, headers);
    const second = await patch(manager, IN_ORDER, headers);
    expect(second.headers["idempotency-replayed"]).toBe("true");
    expect(second.json()).toEqual(first.json());
    expect(await audited()).toEqual(["event_config", "queue_settings"]);
  });

  it("never mixes two simultaneous saves", async () => {
    const manager = await createUserWithCapabilities(ALL);
    const shifted = Object.fromEntries(
      Object.entries(IN_ORDER).map(([field, iso]) => [
        field,
        new Date(Date.parse(iso) + 3_600_000).toISOString(),
      ]),
    );
    const results = await Promise.all([patch(manager, IN_ORDER), patch(manager, shifted)]);
    expect(results.map((res) => res.statusCode)).toEqual([200, 200]);
    const stored = (await read(manager)).json();
    const winner = stored.eventStartsAt === IN_ORDER.eventStartsAt ? IN_ORDER : shifted;
    expect(stored).toMatchObject(winner);
  });
});
