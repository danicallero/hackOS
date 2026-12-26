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
    const sponsor = await insert("INSERT INTO sponsors (enterprise_id) VALUES ($1)", [company]);
    const target = await insert("INSERT INTO challenges (title, author) VALUES ($1, $2)", [
      "Mejor app",
      sponsor,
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
