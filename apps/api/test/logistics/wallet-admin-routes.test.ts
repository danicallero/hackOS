import "./env.js";
import "./wallet-fixtures.js";
import { CAPABILITIES } from "@hackos/shared/capabilities";
import { ERROR_REASONS } from "@hackos/shared/error-reasons";
import sharp from "sharp";
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import type { App } from "../../src/app.js";
import { asUser, buildTestApp, createUserWithCapabilities, truncateAll } from "../helpers.js";

/** H28: Wallet settings editor routes, artwork upload and pass option validation. */

let app: App;
let keySeq = 0;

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
  await stopQueues();
  await closeValkey();
});

function multipart(parts: { field: string; bytes: Buffer }[]) {
  const boundary = `----hackos-${crypto.randomUUID()}`;
  const chunks = parts.flatMap(({ field, bytes }) => [
    Buffer.from(
      `--${boundary}\r\nContent-Disposition: form-data; name="${field}"; filename="${field}.png"\r\nContent-Type: image/png\r\n\r\n`,
    ),
    bytes,
    Buffer.from("\r\n"),
  ]);
  chunks.push(Buffer.from(`--${boundary}--\r\n`));
  return {
    payload: Buffer.concat(chunks),
    headers: { "content-type": `multipart/form-data; boundary=${boundary}` },
  };
}

async function png() {
  return sharp({ create: { width: 375, height: 98, channels: 4, background: "#112233" } })
    .png()
    .toBuffer();
}

async function uploadArtwork(
  manager: number,
  slot: string,
  parts: { field: string; bytes: Buffer }[],
) {
  const body = multipart(parts);
  return app.inject({
    method: "POST",
    url: `/api/event/wallet/artwork/${slot}`,
    headers: { ...asUser(manager), ...body.headers, "idempotency-key": `wa-${++keySeq}` },
    payload: body.payload,
  });
}

describe("Wallet artwork upload route", () => {
  it("stores the base image and derives the Apple scales", async () => {
    const manager = await createUserWithCapabilities([CAPABILITIES.WALLET_MANAGE]);
    const res = await uploadArtwork(manager, "appleStrip", [{ field: "file", bytes: await png() }]);
    expect(res.statusCode).toBe(200);
    expect(res.json().artwork.appleStrip.variants).toHaveProperty("3");
    const reset = await app.inject({
      method: "DELETE",
      url: "/api/event/wallet/artwork/appleStrip",
      headers: asUser(manager),
    });
    expect(reset.statusCode).toBe(200);
  });

  it("rejects an unknown multipart field", async () => {
    const manager = await createUserWithCapabilities([CAPABILITIES.WALLET_MANAGE]);
    const res = await uploadArtwork(manager, "appleStrip", [
      { field: "file4x", bytes: await png() },
    ]);
    expect(res.statusCode).toBe(400);
  });

  it("refuses an image over 5 MB with the limit", async () => {
    const manager = await createUserWithCapabilities([CAPABILITIES.WALLET_MANAGE]);
    const res = await uploadArtwork(manager, "appleStrip", [
      { field: "file", bytes: await png() },
      { field: "file2x", bytes: Buffer.alloc(5 * 1024 * 1024 + 1) },
    ]);
    expect(res.statusCode, res.body).toBe(413);
    expect(res.json().error.details).toEqual({ code: ERROR_REASONS.FILE_TOO_LARGE, maxMb: 5 });
  });

  it("rejects the same scale sent twice", async () => {
    const manager = await createUserWithCapabilities([CAPABILITIES.WALLET_MANAGE]);
    const bytes = await png();
    const res = await uploadArtwork(manager, "appleStrip", [
      { field: "file", bytes },
      { field: "file", bytes },
    ]);
    expect(res.statusCode).toBe(400);
  });
});

describe("Wallet pass option validation", () => {
  async function save(overrides: Record<string, unknown>) {
    const manager = await createUserWithCapabilities([CAPABILITIES.WALLET_MANAGE]);
    const current = await app.inject({
      method: "GET",
      url: "/api/event/wallet",
      headers: asUser(manager),
    });
    const { artwork: _artwork, artworkDefaults: _defaults, ...body } = current.json();
    return app.inject({
      method: "PUT",
      url: "/api/event/wallet",
      headers: { ...asUser(manager), "idempotency-key": `ws-${++keySeq}` },
      payload: { ...body, ...overrides },
    });
  }

  it("rejects fields hackOS manages itself", async () => {
    const res = await save({ appleOptions: { serialNumber: "x" } });
    expect(res.statusCode).toBe(400);
  });

  it("rejects an eventTicket without valid back fields", async () => {
    const res = await save({ appleOptions: { eventTicket: { backFields: "nope" } } });
    expect(res.statusCode).toBe(400);
  });

  it("rejects options larger than 50 KB", async () => {
    const res = await save({ googleClassOptions: { notes: "x".repeat(50_001) } });
    expect(res.statusCode).toBe(400);
  });

  it("accepts a well-formed eventTicket override", async () => {
    const res = await save({
      appleOptions: { eventTicket: { backFields: [{ key: "extra", value: "ok" }] } },
    });
    expect(res.statusCode).toBe(200);
  });
});

describe("Wallet administration access", () => {
  it("rejects all seven routes without the capability without changing state", async () => {
    const manager = await createUserWithCapabilities([CAPABILITIES.WALLET_MANAGE]);
    const other = await createUserWithCapabilities([]);
    const settings = await app.inject({
      method: "GET",
      url: "/api/event/wallet",
      headers: asUser(manager),
    });
    const { artwork: _artwork, artworkDefaults: _defaults, ...body } = settings.json();
    const image = multipart([{ field: "file", bytes: await png() }]);
    const operationId = "00000000-0000-4000-8000-000000000001";
    const requests = [
      { method: "GET" as const, url: "/api/event/wallet" },
      {
        method: "PUT" as const,
        url: "/api/event/wallet",
        payload: { ...body, backgroundColor: "#123456" },
      },
      { method: "DELETE" as const, url: "/api/event/wallet" },
      {
        method: "POST" as const,
        url: "/api/event/wallet/artwork/appleStrip",
        payload: image.payload,
        headers: image.headers,
      },
      { method: "DELETE" as const, url: "/api/event/wallet/artwork/appleStrip" },
      {
        method: "POST" as const,
        url: "/api/event/wallet/operations",
        payload: { kind: "refresh" },
      },
      { method: "GET" as const, url: `/api/event/wallet/operations/${operationId}` },
    ];
    const { pool } = await import("../../src/db/pool.js");
    const snapshot = async () =>
      Promise.all(
        ["wallet_settings", "wallet_artwork", "wallet_operations", "audit_log"].map(
          async (table) => (await pool.query(`SELECT * FROM ${table} ORDER BY 1`)).rows,
        ),
      );
    const before = await snapshot();
    for (const request of requests) {
      for (const [headers, expected] of [
        [{}, 401],
        [asUser(other), 403],
      ] as const) {
        const response = await app.inject({
          ...request,
          headers: { ...request.headers, ...headers, "idempotency-key": `access-${++keySeq}` },
        });
        expect(response.statusCode, `${request.method} ${request.url}`).toBe(expected);
        expect(await snapshot()).toEqual(before);
      }
    }
  });
});
