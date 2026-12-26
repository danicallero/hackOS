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
  await audit(pool, {
    actorId: staff,
    entityType: "user",
    entityId: person,
    action: "profile_update",
  });
  await audit(pool, {
    actorId: staff,
    entityType: "role",
    entityId: 1,
    action: "assign_user",
    after: { userId: person },
  });
  await auditMany(pool, [
    {
      actorId: staff,
      entityType: "data_subject_request",
      entityId: request.id,
      action: "requested",
    },
    { actorId: staff, entityType: "badge", entityId: person, action: "remove" },
    { actorId: staff, entityType: "challenge", entityId: person, action: "updated" },
  ]);
  await audit(pool, {
    actorId: null,
    entityType: "user",
    entityId: person,
    action: "staff_notes_updated",
    ip: null,
    userAgent: null,
  });
  expect(await subjects()).toEqual([
    { action: "profile_update", subject_user_id: person },
    { action: "assign_user", subject_user_id: person },
    { action: "requested", subject_user_id: person },
    { action: "remove", subject_user_id: person },
    // A catalog entity whose id happens to equal a user id is about nobody.
    { action: "updated", subject_user_id: null },
    // Identity-free events name no person (H54).
    { action: "staff_notes_updated", subject_user_id: null },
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
  await audit(pool, {
    actorId: reader,
    entityType: "user",
    entityId: other,
    action: "profile_update",
  });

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
  await audit(pool, {
    actorId: reader,
    entityType: "user",
    entityId: person,
    action: "profile_update",
  });
  await audit(pool, { actorId: person, entityType: "challenge", entityId: 1, action: "updated" });
  await audit(pool, {
    actorId: null,
    actorKind: "system",
    initiatedBy: person,
    entityType: "challenge",
    entityId: 2,
    action: "published",
  });
  await audit(pool, { actorId: reader, entityType: "challenge", entityId: 3, action: "deleted" });

  const trail = await app.inject({
    method: "GET",
    url: `/api/audit?userId=${person}`,
    headers: asUser(reader),
  });
  expect(trail.statusCode).toBe(200);
  expect(trail.json().items.map((row: { action: string }) => row.action)).toEqual([
    "published",
    "updated",
    "profile_update",
  ]);
});
