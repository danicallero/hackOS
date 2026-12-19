import "./env.js";
import { CAPABILITIES } from "@hackos/shared/capabilities";
import { beforeEach, describe, expect, it } from "vitest";
import type { App } from "../../src/app.js";
import { pool } from "../../src/db/pool.js";
import { asUser, createUserWithCapabilities, useTestApp } from "../helpers.js";
import { createRoom } from "./fixtures.js";

/** H53: every room administration mutation leaves exactly one audit row. */

const getApp = useTestApp();
let app: App;
let adminId: number;

beforeEach(async () => {
  app = await getApp();
  adminId = await createUserWithCapabilities([
    CAPABILITIES.QUEUE_ADMIN,
    CAPABILITIES.QUEUE_OPERATE,
  ]);
});

async function auditActions(roomId: number): Promise<string[]> {
  const { rows } = await pool.query(
    `SELECT action FROM audit_log
      WHERE entity_type = 'room' AND entity_id = $1 AND actor_id = $2 ORDER BY id`,
    [String(roomId), adminId],
  );
  return rows.map((row) => row.action);
}

const send = (method: "POST" | "PATCH", url: string, payload: Record<string, unknown> = {}) =>
  app.inject({ method, url, headers: asUser(adminId), payload });

describe("room administration audit (H53)", () => {
  it("audits creating and updating a room", async () => {
    const created = await send("POST", "/api/queue/rooms", { name: "Aula 1" });
    expect(created.statusCode).toBe(201);
    const roomId = created.json().id;
    expect((await send("PATCH", `/api/queue/rooms/${roomId}`, { name: "Aula 2" })).statusCode).toBe(
      200,
    );
    expect(await auditActions(roomId)).toEqual(["create", "update"]);
  });

  it("audits pausing and resuming once each, with no row for a repeated pause (H35)", async () => {
    const roomId = await createRoom();
    expect((await send("POST", `/api/queue/rooms/${roomId}/pause`)).statusCode).toBe(200);
    expect((await send("POST", `/api/queue/rooms/${roomId}/pause`)).statusCode).toBe(200);
    expect((await send("POST", `/api/queue/rooms/${roomId}/resume`)).statusCode).toBe(200);
    expect((await send("POST", `/api/queue/rooms/${roomId}/resume`)).statusCode).toBe(200);
    expect(await auditActions(roomId)).toEqual(["pause", "resume"]);
  });

  it("lets queue:admin alone pause and resume a room (H35, #1675)", async () => {
    const roomId = await createRoom();
    const roomAdmin = await createUserWithCapabilities([CAPABILITIES.QUEUE_ADMIN]);
    const post = (action: "pause" | "resume") =>
      app.inject({
        method: "POST",
        url: `/api/queue/rooms/${roomId}/${action}`,
        headers: asUser(roomAdmin),
      });
    expect((await post("pause")).json()).toEqual({ roomId, isPaused: true });
    expect((await post("resume")).json()).toEqual({ roomId, isPaused: false });
  });
});
