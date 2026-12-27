import "./env.js";
import { randomUUID } from "node:crypto";
import { CAPABILITIES, type Capability } from "@hackos/shared/capabilities";
import { describe, expect, it } from "vitest";
import { pool } from "../../src/db/pool.js";
import { audit } from "../../src/lib/audit.js";
import { runWithRequestContext } from "../../src/runtime/request-context.js";
import { asUser, createUser, createUserWithCapabilities, useTestApp } from "../helpers.js";

const getApp = useTestApp();

async function read(reader: number, path = "") {
  const app = await getApp();
  const response = await app.inject({
    method: "GET",
    url: `/api/audit${path}`,
    headers: asUser(reader),
  });
  expect(response.statusCode).toBe(200);
  return response.json();
}

const readerWith = (...extra: Capability[]) =>
  createUserWithCapabilities([CAPABILITIES.AUDIT_READ, ...extra]);

async function insert(sql: string, params: unknown[] = []): Promise<number> {
  const { rows } = await pool.query<{ id: number }>(`${sql} RETURNING id`, params);
  return rows[0]!.id;
}

const room = (name: string) => insert("INSERT INTO rooms (name) VALUES ($1)", [name]);
const project = (name: string) => insert("INSERT INTO repos (name) VALUES ($1)", [name]);

describe("names in the audit log (H53)", () => {
  it("names people and things, says what is gone and keeps anonymous people anonymous", async () => {
    const reader = await readerWith();
    const pau = await createUser({ name: "Pau Ruiz" });
    const left = await createUser({ name: "Secreta Persona" });
    const roomId = await room("Aula 1");
    await audit(pool, {
      actorId: reader,
      entityType: "role",
      entityId: 987_654,
      action: "remove_user",
      before: { userId: pau },
    });
    await audit(pool, {
      actorId: left,
      entityType: "room",
      entityId: roomId,
      action: "update",
      after: { name: "Aula 1" },
    });
    await pool.query("UPDATE users SET account_state = 'removal_pending' WHERE id = $1", [left]);

    const { items, names } = await read(reader);
    expect(names).toMatchObject({
      [`user:${pau}`]: { name: "Pau Ruiz" },
      [`room:${roomId}`]: { name: "Aula 1" },
      "role:987654": { name: null, gone: true },
    });
    expect(JSON.stringify([items, names])).not.toContain("Secreta");
  });

  it("recovers the last name of what was deleted, also for entries written before", async () => {
    const reader = await readerWith();
    const entry = { actorId: reader, entityType: "room", entityId: 4321 } as const;
    await audit(pool, { ...entry, action: "pause", before: { isPaused: false } });
    await audit(pool, { ...entry, action: "delete", before: { name: "Aula vieja" } });
    // It kept the whole room one level down, where a name is stored as private.
    const older = { ...entry, entityId: 4322 };
    await audit(pool, { ...older, action: "pause", before: { isPaused: false } });
    await audit(pool, { ...older, action: "delete", before: { room: { name: "Aula antigua" } } });
    const { names } = await read(reader, "?action=pause");
    expect(names["room:4321"]).toEqual({ name: "Aula vieja", gone: true });
    expect(names["room:4322"]).toEqual({ name: null, gone: true });
  });

  it("hides project names from readers who cannot read projects", async () => {
    const repo = await project("Proyecto reservado");
    const plain = await readerWith();
    const staff = await readerWith(CAPABILITIES.PROJECTS_READ);
    await audit(pool, { actorId: plain, entityType: "project", entityId: repo, action: "submit" });

    const hidden = await read(plain);
    expect(hidden.names[`project:${repo}`]).toEqual({ name: null, hidden: true });
    expect(JSON.stringify(hidden)).not.toContain("reservado");
    expect((await read(plain, "?search=reservado")).total).toBe(0);
    expect((await read(staff)).names[`project:${repo}`]).toEqual({ name: "Proyecto reservado" });
    expect((await read(staff, "?search=reservado")).total).toBe(1);
  });

  it("says whose turn it was from the queue entry", async () => {
    const reader = await readerWith(CAPABILITIES.PROJECTS_READ);
    const repo = await project("Marea");
    const company = await insert("INSERT INTO enterprises (name) VALUES ('Marusía')");
    const target = await insert("INSERT INTO challenges (title, enterprise_id) VALUES ($1, $2)", [
      "Mejor app",
      company,
    ]);
    const turn = await insert(
      "INSERT INTO queue_entries (challenge_id, repo_id, position) VALUES ($1, $2, 1)",
      [target, repo],
    );
    await audit(pool, {
      actorId: reader,
      entityType: "queue_entry",
      entityId: turn,
      action: "call_next",
    });
    const { items, names } = await read(reader);
    expect(items[0].about).toEqual({
      project: { kind: "project", id: String(repo) },
      challenge: { kind: "challenge", id: String(target) },
    });
    expect(names).toMatchObject({
      [`project:${repo}`]: { name: "Marea" },
      [`challenge:${target}`]: { name: "Mejor app" },
    });
  });

  it("uses the same number of queries for one entry and for fifty", async () => {
    const reader = await readerWith();
    const count = async (limit: number) => {
      const spy = await import("vitest").then(({ vi }) => vi.spyOn(pool, "query"));
      await read(reader, `?limit=${limit}`);
      const calls = spy.mock.calls.length;
      spy.mockRestore();
      return calls;
    };
    for (let i = 0; i < 50; i += 1) {
      const roomId = await room(`Aula ${i}`);
      await audit(pool, {
        actorId: reader,
        entityType: "room",
        entityId: roomId,
        action: "pause",
      });
    }
    expect(await count(50)).toBe(await count(1));
  });
});

describe("names of several things (H53)", () => {
  const textField = (key: string, es: string) => ({
    key,
    kind: "text",
    label: { es, gl: es, en: es },
  });

  it("names a list of answers by its question, its answers, and a file by the question it answers", async () => {
    const reader = await readerWith();
    const template = JSON.stringify([textField("city", "Ciudad")]);
    const form = await insert("INSERT INTO applications (name, template) VALUES ('Hackers', $1)", [
      template,
    ]);
    const library = randomUUID();
    await pool.query(
      "INSERT INTO form_libraries (id, application_id, field_key) VALUES ($1, $2, 'city')",
      [library, form],
    );
    const answer = await insert(
      "INSERT INTO form_library_values (library_id, name) VALUES ($1, 'Lugo')",
      [library],
    );
    await pool.query("INSERT INTO project_form_versions (template) VALUES ($1), ($2)", [
      JSON.stringify([textField("logo", "Imagen")]),
      JSON.stringify([textField("logo", "Logotipo")]),
    ]);
    // Earlier releases wrote these two actions.
    await pool.query(
      `INSERT INTO audit_log (actor_id, entity_type, entity_id, action, after)
       VALUES ($1, 'form_library', $2, 'propose', $3), ($1, 'project', $4, 'file_upload', $5)`,
      [
        reader,
        library,
        { id: answer },
        await project("Marea"),
        { key: "projects/1/x.png", fieldKey: "logo" },
      ],
    );
    const { names } = await read(reader);
    expect(names).toMatchObject({
      [`library:${library}`]: { name: "Ciudad" },
      [`answer:${answer}`]: { name: "Lugo" },
      "question:logo": { name: "Logotipo" },
    });
  });

  it("finds the applicants of a duplicate case and the one who was kept", async () => {
    const reader = await readerWith();
    const pau = await createUser({ name: "Pau Ruiz" });
    const other = await createUser({ name: "Pau R." });
    const form = await insert("INSERT INTO applications (name, template) VALUES ('Hackers', '[]')");
    const version = await insert(
      "INSERT INTO application_form_versions (application_id, version, template) VALUES ($1, 1, '[]')",
      [form],
    );
    const response = (user: number) =>
      insert(
        "INSERT INTO application_responses (application_id, user_id, application_form_version_id) VALUES ($1, $2, $3)",
        [form, user, version],
      );
    const [first, second] = [await response(pau), await response(other)];
    const caseId = await insert(
      `INSERT INTO application_duplicate_cases
         (application_id, first_response_id, second_response_id, pair_key, status, kept_response_id)
       VALUES ($1, $2, $3, 'pair', 'dismissed', $2)`,
      [form, first, second],
    );
    await audit(pool, {
      actorId: reader,
      entityType: "application_duplicate_case",
      entityId: caseId,
      action: "dismissed",
    });
    const { items, names } = await read(reader);
    expect(items[0].about).toEqual({
      application: { kind: "application", id: String(form) },
      person: { kind: "user", id: String(pau) },
    });
    expect(items[0].things).toEqual([
      { kind: "user", id: String(pau) },
      { kind: "user", id: String(other) },
    ]);
    expect(names).toMatchObject({
      [`user:${pau}`]: { name: "Pau Ruiz" },
      [`user:${other}`]: { name: "Pau R." },
      [`application:${form}`]: { name: "Hackers" },
    });
  });

  it("recovers what a merged entry was called from when it was added or renamed", async () => {
    const reader = await readerWith();
    const entry = { actorId: reader, entityType: "university", entityId: 4321 } as const;
    await audit(pool, { ...entry, action: "created", after: { name: "UDC vieja" } });
    await audit(pool, { ...entry, action: "updated", after: { name: "UdC" } });
    await audit(pool, {
      ...entry,
      entityId: 4322,
      action: "merged",
      after: { mergedIds: [4321] },
    });
    const { names } = await read(reader, "?action=merged");
    expect(names["university:4321"]).toEqual({ name: "UdC", gone: true });
  });
});

describe("the history of one thing (H53)", () => {
  it("only has its own entries, also those stored under two ids", async () => {
    const reader = await readerWith();
    const write = (entityType: "role" | "room", entityId: number) =>
      audit(pool, { actorId: reader, entityType, entityId, action: "update" });
    await write("role", 3);
    await write("role", 33);
    await write("room", 3);
    await audit(pool, {
      actorId: reader,
      entityType: "event_config",
      entityId: 1,
      action: "updated",
    });
    await audit(pool, {
      actorId: reader,
      entityType: "application",
      entityId: 3,
      action: "updated",
    });
    for (const entityId of ["3:7", "33:7"])
      await audit(pool, {
        actorId: reader,
        entityType: "application_late_grant",
        entityId,
        action: "granted",
      });
    const found = async (about: string) => {
      const { items, total } = await read(reader, `?about=${about}`);
      expect(total).toBe(items.length);
      return items.map((row: { entity_type: string; entity_id: string }) => [
        row.entity_type,
        row.entity_id,
      ]);
    };
    expect(await found("role:3")).toEqual([["role", "3"]]);
    expect(await found("room:3")).toEqual([["room", "3"]]);
    expect(await found("settings")).toEqual([["event_config", "1"]]);
    expect(await found("application:3")).toEqual([
      ["application_late_grant", "3:7"],
      ["application", "3"],
    ]);
  });

  it("is not for who cannot read the audit log, and refuses what has none", async () => {
    const app = await getApp();
    const status = async (user: number, about: string) =>
      (
        await app.inject({
          method: "GET",
          url: `/api/audit?about=${about}`,
          headers: asUser(user),
        })
      ).statusCode;
    const admin = await createUserWithCapabilities([
      CAPABILITIES.PERMISSIONS_MANAGE,
      CAPABILITIES.QUEUE_ADMIN,
      CAPABILITIES.EVENT_MANAGE,
    ]);
    for (const about of ["role:3", "room:3", "settings"])
      expect(await status(admin, about)).toBe(403);
    const reader = await readerWith();
    for (const about of ["role", "settings:1", "user:3", "role:x"])
      expect(await status(reader, about)).toBe(400);
  });
});

describe("audit filters (H53)", () => {
  it("finds an entry by who did it, who it is about and what it is about", async () => {
    const reader = await readerWith();
    const ana = await createUser({ name: "Ana López", email: "ana@example.test" });
    const pau = await createUser({ name: "Pau Ruíz", email: "pau@example.test" });
    const roomId = await room("Salón de actos");
    await audit(pool, {
      actorId: ana,
      entityType: "role",
      entityId: 1,
      action: "assign_user",
      after: { userId: pau },
    });
    await audit(pool, { actorId: ana, entityType: "room", entityId: roomId, action: "pause" });

    const totals = async (path: string) => (await read(reader, path)).total;
    expect(await totals("?search=lopez")).toBe(2);
    expect(await totals("?search=PAU%20ruiz")).toBe(1);
    expect(await totals("?search=salon")).toBe(1);
    expect(await totals("?search=nadie")).toBe(0);
    expect(await totals("?area=judging")).toBe(1);
    expect(await totals("?area=roles")).toBe(1);
    expect(await totals("?events=room:pause,role:assign_user")).toBe(2);
    expect(await totals("?events=room:assign_user")).toBe(0);
  });
});

describe("one audit entry (H53)", () => {
  it("comes with its request and the closest entries about the same thing", async () => {
    const reader = await readerWith();
    const roomId = await room("Aula 2");
    const entry = { actorId: reader, entityType: "room", entityId: roomId } as const;
    for (const action of ["create", "pause", "resume", "pause"] as const)
      await audit(pool, { ...entry, action });
    await runWithRequestContext({ requestId: randomUUID() }, async () => {
      await audit(pool, { ...entry, action: "assign_enterprise" });
      await audit(pool, { ...entry, action: "assign_queue_group" });
      await audit(pool, { actorId: reader, entityType: "role", entityId: 1, action: "update" });
    });
    await audit(pool, { ...entry, action: "delete" });

    const { items } = await read(reader, "?events=room:assign_enterprise");
    const detail = await read(reader, `/${items[0].id}`);
    const actions = (rows: { action: string }[]) => rows.map((row) => row.action);
    expect(detail.action).toBe("assign_enterprise");
    expect(actions(detail.related)).toEqual(["assign_queue_group", "update"]);
    expect(actions(detail.nearby)).toEqual(["delete", "pause", "resume", "pause"]);
    expect(detail.names[`room:${roomId}`]).toEqual({ name: "Aula 2" });
  });
});
