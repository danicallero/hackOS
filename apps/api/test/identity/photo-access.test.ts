import { CAPABILITIES } from "@hackos/shared/capabilities";
import { beforeEach, describe, expect, it } from "vitest";
import type { App } from "../../src/app.js";
import { pool } from "../../src/db/pool.js";
import { asUser, createUser, createUserWithCapabilities, useTestApp } from "../helpers.js";
import { admitParticipant } from "../projects/fixtures.js";

/** H44, H48, H61, H63, H64: who may open an account photo (GET /api/users/:id/photo). */

const PNG = Buffer.concat([
  Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
  Buffer.from("png-body"),
]);

let app: App;
let seq = 0;
const getApp = useTestApp();
beforeEach(async () => {
  app = await getApp();
});

async function attendee(): Promise<number> {
  const id = await createUser({ emailVerified: true });
  await admitParticipant(id);
  return id;
}

async function personWithSharedPhoto(): Promise<number> {
  const id = await attendee();
  const boundary = `----hackos-${crypto.randomUUID()}`;
  const payload = Buffer.concat([
    Buffer.from(
      `--${boundary}\r\nContent-Disposition: form-data; name="file"; filename="me.png"\r\nContent-Type: image/png\r\n\r\n`,
    ),
    PNG,
    Buffer.from(`\r\n--${boundary}--\r\n`),
  ]);
  const up = await app.inject({
    method: "POST",
    url: "/api/me/photo",
    headers: {
      ...asUser(id),
      "content-type": `multipart/form-data; boundary=${boundary}`,
      "idempotency-key": `photo-${++seq}`,
    },
    payload,
  });
  expect(up.statusCode).toBe(200);
  const shared = await app.inject({
    method: "PUT",
    url: "/api/me/public-profile",
    headers: { ...asUser(id), "idempotency-key": `profile-${++seq}` },
    payload: {
      directoryVisible: true,
      showSurname: false,
      showPhoto: true,
      showProject: true,
      headline: null,
      locationNote: null,
    },
  });
  expect(shared.statusCode).toBe(200);
  return id;
}

function photoStatus(subject: number, viewer: number) {
  return app
    .inject({ method: "GET", url: `/api/users/${subject}/photo`, headers: asUser(viewer) })
    .then((res) => res.statusCode);
}

describe("account photo access", () => {
  it("keeps a synthetic subject's photo from real staff and a real subject's from synthetic staff", async () => {
    const real = await personWithSharedPhoto();
    const fixture = await personWithSharedPhoto();
    await pool.query("UPDATE users SET is_test_account = true WHERE id = $1", [fixture]);
    const staff = await createUserWithCapabilities([CAPABILITIES.USERS_READ]);
    const syntheticStaff = await createUserWithCapabilities([CAPABILITIES.USERS_READ]);
    await pool.query("UPDATE users SET is_test_account = true WHERE id = $1", [syntheticStaff]);

    // The speaker grant would let any attendee through; the fixture boundary still wins for staff.
    const schedule = await pool.query(
      `INSERT INTO schedule (title, starts_at, ends_at, visibility, audiences)
       VALUES ('Talk', now() + interval '1 hour', now() + interval '2 hours', 'shown', '{participant}')
       RETURNING id`,
    );
    await pool.query(`INSERT INTO schedule_speakers (schedule_id, user_id) VALUES ($1, $2)`, [
      schedule.rows[0].id,
      real,
    ]);

    expect(await photoStatus(real, staff)).toBe(200);
    expect(await photoStatus(fixture, staff)).toBe(404);
    expect(await photoStatus(real, syntheticStaff)).toBe(404);
  });

  it("shows a speaker's or company representative's shared photo to any attendee", async () => {
    const viewer = await attendee();
    const speaker = await personWithSharedPhoto();
    const rep = await personWithSharedPhoto();
    const stranger = await personWithSharedPhoto();
    expect(await photoStatus(speaker, viewer)).toBe(404);

    const schedule = await pool.query(
      `INSERT INTO schedule (title, starts_at, ends_at, visibility, audiences)
       VALUES ('Talk', now() + interval '1 hour', now() + interval '2 hours', 'shown', '{participant}')
       RETURNING id`,
    );
    await pool.query(`INSERT INTO schedule_speakers (schedule_id, user_id) VALUES ($1, $2)`, [
      schedule.rows[0].id,
      speaker,
    ]);
    const enterprise = await pool.query(
      `INSERT INTO enterprises (name, visibility) VALUES ('Acme', 'visible') RETURNING id`,
    );
    await pool.query(`INSERT INTO sponsors (enterprise_id, user_id) VALUES ($1, $2)`, [
      enterprise.rows[0].id,
      rep,
    ]);

    expect(await photoStatus(speaker, viewer)).toBe(200);
    expect(await photoStatus(rep, viewer)).toBe(200);
    expect(await photoStatus(stranger, viewer)).toBe(404);
  });

  it("shows a requester's shared photo only to the helpers their request reached and to managers", async () => {
    const requester = await personWithSharedPhoto();
    const reached = await createUserWithCapabilities([CAPABILITIES.HELPDESK_OFFER]);
    const unreached = await createUserWithCapabilities([CAPABILITIES.HELPDESK_OFFER]);
    const manager = await createUserWithCapabilities([CAPABILITIES.HELPDESK_MANAGE]);
    expect(await photoStatus(requester, manager)).toBe(404);

    const request = await pool.query(
      `INSERT INTO help_requests (requester_id, description, location, other, routing, status)
       VALUES ($1, 'stuck', 'A1', true, 'none', 'open') RETURNING id`,
      [requester],
    );
    await pool.query(`INSERT INTO help_request_recipients (request_id, user_id) VALUES ($1, $2)`, [
      request.rows[0].id,
      reached,
    ]);

    expect(await photoStatus(requester, reached)).toBe(200);
    expect(await photoStatus(requester, unreached)).toBe(404);
    expect(await photoStatus(requester, manager)).toBe(200);
  });
});
