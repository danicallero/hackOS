import "./env.js";
import { beforeEach, describe, expect, it } from "vitest";
import type { App } from "../../src/app.js";
import { asUser, createUser, useTestApp } from "../helpers.js";
import { issueTicket } from "./fixtures.js";

/**
 * Must not import wallet-fixtures.ts: config is parsed once per module graph, so only a
 * separate file can exercise the unconfigured path.
 */

const getApp = useTestApp();
let app: App;

beforeEach(async () => {
  app = await getApp();
});

describe("H28 wallet providers unconfigured", () => {
  it.each([
    ["Apple Wallet instead of an invalid/empty signature", "apple/ticket.pkpass"],
    ["Google Wallet", "google/ticket"],
  ])("returns 503 for %s", async (_provider, path) => {
    const uid = await createUser();
    await issueTicket(uid, "ticket-unconfigured");

    const res = await app.inject({
      method: "GET",
      url: `/api/me/wallet/${path}`,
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
