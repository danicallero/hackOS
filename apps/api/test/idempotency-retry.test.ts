import type { FastifyReply, FastifyRequest } from "fastify";
import { afterEach, describe, expect, it, vi } from "vitest";
import { useTestApp } from "./helpers.js";

useTestApp();

afterEach(() => {
  vi.restoreAllMocks();
});

function fakeRequest(key: string): FastifyRequest {
  return {
    method: "POST",
    url: "/api/probe",
    routeOptions: { url: "/api/probe" },
    headers: { "idempotency-key": key },
    params: {},
    body: { a: 1 },
    userId: null,
  } as unknown as FastifyRequest;
}

function fakeReply(statusCode = 200): FastifyReply {
  const reply = { statusCode, header: () => reply, code: () => reply, send: () => reply };
  return reply as unknown as FastifyReply;
}

describe("idempotency reclaim (H22)", () => {
  it("gives concurrent reclaims of an abandoned key exactly one winner (H22)", async () => {
    const { idempotencyGuard } = await import("../src/lib/idempotency.js");
    const { pool } = await import("../src/db/pool.js");
    await idempotencyGuard(fakeRequest("abandoned"), fakeReply());
    await pool.query(
      "UPDATE idempotency_keys SET created_at = now() - interval '1 minute' WHERE key = 'abandoned'",
    );

    // Hold both reads until each retry has seen the old row.
    const original = pool.query.bind(pool);
    let reads = 0;
    let release!: () => void;
    const bothRead = new Promise<void>((resolve) => {
      release = resolve;
    });
    vi.spyOn(pool, "query").mockImplementation((async (text: string, params?: unknown[]) => {
      const result = await original(text, params);
      if (text.startsWith("SELECT request_hash")) {
        if (++reads === 2) release();
        await bothRead;
      }
      return result;
    }) as never);

    const outcomes = await Promise.allSettled([
      idempotencyGuard(fakeRequest("abandoned"), fakeReply()),
      idempotencyGuard(fakeRequest("abandoned"), fakeReply()),
    ]);

    expect(outcomes.map((o) => o.status).sort()).toEqual(["fulfilled", "rejected"]);
  });
});
