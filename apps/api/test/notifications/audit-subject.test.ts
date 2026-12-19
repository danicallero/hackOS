import { CAPABILITIES } from "@hackos/shared/capabilities";
import { expect, it } from "vitest";
import { pool } from "../../src/db/pool.js";
import { audit, auditMany } from "../../src/lib/audit.js";
import { asUser, createUser, createUserWithCapabilities, useTestApp } from "../helpers.js";

const getApp = useTestApp();

async function subjects() {
  const { rows } = await pool.query<{ action: string; subject_user_id: number | null }>(
    "SELECT action, subject_user_id FROM audit_log ORDER BY id",
  );
  return rows;
}

it("names the person an entry is about, whatever entity it is stored under (H53)", async () => {
  const staff = await createUser();
  const person = await createUser();
  const {
    rows: [request],
  } = await pool.query<{ id: number }>(
    "INSERT INTO data_subject_requests (subject_user_id, requested_by, type) VALUES ($1, $2, 'export') RETURNING id",
    [person, staff],
  );
  if (!request) throw new Error("data-subject request not created");
  await audit(pool, { actorId: staff, entityType: "user", entityId: person, action: "a" });
  await audit(pool, {
    actorId: staff,
    entityType: "role",
    entityId: 1,
    action: "b",
    after: { userId: person },
  });
  await auditMany(pool, [
    { actorId: staff, entityType: "data_subject_request", entityId: request.id, action: "c" },
    { actorId: staff, entityType: "onboarding_step_state", entityId: `${person}:x`, action: "d" },
    { actorId: staff, entityType: "challenge", entityId: person, action: "e" },
  ]);
  await audit(pool, {
    actorId: null,
    entityType: "user",
    entityId: person,
    action: "f",
    ip: null,
    userAgent: null,
  });
  expect(await subjects()).toEqual([
    { action: "a", subject_user_id: person },
    { action: "b", subject_user_id: person },
    { action: "c", subject_user_id: person },
    { action: "d", subject_user_id: person },
    // A catalog entity whose id happens to equal a user id is about nobody.
    { action: "e", subject_user_id: null },
    // Identity-free events name no person (H54).
    { action: "f", subject_user_id: null },
  ]);
});

it("filters the trail by the person it is about, apart from what they did (H53)", async () => {
  const app = await getApp();
  const reader = await createUserWithCapabilities([CAPABILITIES.AUDIT_READ]);
  const person = await createUser();
  const other = await createUser();
  await audit(pool, {
    actorId: reader,
    entityType: "role",
    entityId: 1,
    action: "assign_user",
    after: { userId: person },
  });
  await audit(pool, { actorId: person, entityType: "challenge", entityId: 1, action: "updated" });
  await audit(pool, { actorId: reader, entityType: "user", entityId: other, action: "x" });

  const about = await app.inject({
    method: "GET",
    url: `/api/audit?subjectUserId=${person}`,
    headers: asUser(reader),
  });
  expect(about.statusCode).toBe(200);
  expect(about.json()).toMatchObject({
    total: 1,
    items: [{ action: "assign_user", subject_user_id: person }],
  });

  const by = await app.inject({
    method: "GET",
    url: `/api/audit?actorId=${person}`,
    headers: asUser(reader),
  });
  expect(by.json()).toMatchObject({ total: 1, items: [{ action: "updated" }] });

  const denied = await app.inject({
    method: "GET",
    url: `/api/audit?subjectUserId=${person}`,
    headers: asUser(person),
  });
  expect(denied.statusCode).toBe(403);
});

it("reads a person's whole trail: about them, by them and initiated by them (H53)", async () => {
  const app = await getApp();
  const reader = await createUserWithCapabilities([CAPABILITIES.AUDIT_READ]);
  const person = await createUser();
  await audit(pool, { actorId: reader, entityType: "user", entityId: person, action: "about" });
  await audit(pool, { actorId: person, entityType: "challenge", entityId: 1, action: "by" });
  await audit(pool, {
    actorId: null,
    actorKind: "system",
    initiatedBy: person,
    entityType: "challenge",
    entityId: 2,
    action: "initiated",
  });
  await audit(pool, { actorId: reader, entityType: "challenge", entityId: 3, action: "unrelated" });

  const trail = await app.inject({
    method: "GET",
    url: `/api/audit?userId=${person}`,
    headers: asUser(reader),
  });
  expect(trail.statusCode).toBe(200);
  expect(trail.json().items.map((row: { action: string }) => row.action)).toEqual([
    "initiated",
    "by",
    "about",
  ]);
});
