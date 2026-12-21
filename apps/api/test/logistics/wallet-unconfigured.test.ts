import "./env.js";
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import type { App } from "../../src/app.js";
import { asUser, buildTestApp, createUser, truncateAll } from "../helpers.js";
import { issueTicket } from "./fixtures.js";

/**
 * Must not import wallet-fixtures.ts: config is parsed once per module graph, so only a
 * separate file can exercise the unconfigured path.
 */

let app: App;

beforeEach(async () => {
  await truncateAll();
  const { valkey } = await import("../../src/lib/valkey.js");
  await valkey.flushdb();
  app ??= await buildTestApp();
});

afterAll(async () => {
  await app?.close();
  const { stopQueues } = await import("../../src/lib/queues.js");
  const { closeValkey } = await import("../../src/lib/valkey.js");
  const { pool } = await import("../../src/db/pool.js");
  await stopQueues();
  await closeValkey();
  await pool.end();
});

describe("H28 wallet providers unconfigured", () => {
  it("returns 503 for Apple Wallet instead of an invalid/empty signature", async () => {
    const uid = await createUser();
    await issueTicket(uid, "ticket-unconfigured-apple");

    const res = await app.inject({
      method: "GET",
      url: "/api/me/wallet/apple/ticket.pkpass",
      headers: asUser(uid),
    });
    expect(res.statusCode).toBe(503);
    expect(res.json().error.code).toBe("service_unavailable");
  });

  it("returns 503 for Google Wallet", async () => {
    const uid = await createUser();
    await issueTicket(uid, "ticket-unconfigured-google");

    const res = await app.inject({
      method: "GET",
      url: "/api/me/wallet/google/ticket",
      headers: asUser(uid),
    });
    expect(res.statusCode).toBe(503);
    expect(res.json().error.code).toBe("service_unavailable");
  });

  it("marks an Apple alert delivery skipped instead of sent", async () => {
    const uid = await createUser();
    await issueTicket(uid, "ticket-unconfigured-alert");
    const { pool } = await import("../../src/db/pool.js");
    const pass = await pool.query(
      `INSERT INTO wallet_passes (user_id, purpose, platform, serial_number, authentication_token)
       VALUES ($1, 'ticket', 'apple', 'unconfigured-serial', 'token') RETURNING id`,
      [uid],
    );
    await pool.query(
      `INSERT INTO wallet_pass_devices (pass_id, device_library_identifier, push_token)
       VALUES ($1, 'device', 'push')`,
      [pass.rows[0].id],
    );
    const { createWalletOperation, operationSummary, processWalletOperations } = await import(
      "../../src/modules/logistics/wallet-operations.js"
    );
    const operation = await createWalletOperation(uid, "unconfigured-refresh", "refresh");
    await processWalletOperations();
    expect(await operationSummary(operation.id)).toMatchObject({ sent: 0, skipped: 1 });
  });
});
