import "./env.js";
import { generateKeyPairSync } from "node:crypto";
import { EventEmitter } from "node:events";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

/** #966 APNs HTTP/2 transport: session reuse, response parsing and failure paths (no network). */

class FakeRequest extends EventEmitter {
  headers: Record<string, unknown>;
  written = "";
  timeoutHandler: (() => void) | undefined;
  destroy = vi.fn((error?: Error) => {
    if (error) this.emit("error", error);
  });
  constructor(headers: Record<string, unknown>) {
    super();
    this.headers = headers;
  }
  setTimeout(_ms: number, handler: () => void) {
    this.timeoutHandler = handler;
  }
  setEncoding() {}
  end(payload: string) {
    this.written = payload;
  }
}

class FakeSession extends EventEmitter {
  closed = false;
  destroyed = false;
  requests: FakeRequest[] = [];
  close = vi.fn(() => {
    this.closed = true;
  });
  request(headers: Record<string, unknown>) {
    const req = new FakeRequest(headers);
    this.requests.push(req);
    return req;
  }
}

const http2 = vi.hoisted(() => ({ sessions: [] as unknown[], connect: vi.fn() }));

vi.mock("node:http2", () => ({ connect: http2.connect }));

const { config } = await import("../../src/config.js");

function latest(): FakeSession {
  return http2.sessions.at(-1) as FakeSession;
}

function respond(req: FakeRequest, status: number, body?: string) {
  req.emit("response", { ":status": status });
  if (body) req.emit("data", body);
  req.emit("end");
}

beforeEach(() => {
  const { privateKey } = generateKeyPairSync("ec", { namedCurve: "P-256" });
  const pem = privateKey.export({ type: "pkcs8", format: "pem" }).toString();
  Object.assign(config, {
    APNS_KEY_ID: "ABC123DEFG",
    APNS_AUTH_KEY_P8: Buffer.from(pem).toString("base64"),
    APPLE_TEAM_IDENTIFIER: "TEAM123456",
    APNS_BUNDLE_ID: "org.example.app",
    liveActivityApnsConfigured: true,
  });
  http2.sessions.length = 0;
  http2.connect.mockReset().mockImplementation(() => {
    const session = new FakeSession();
    http2.sessions.push(session);
    return session;
  });
});

afterEach(() => {
  Object.assign(config, { liveActivityApnsConfigured: false });
});

const push = { token: "device-token", priority: 10 as const, payload: { aps: { event: "start" } } };

describe("createApnsTransport", () => {
  it("is absent when APNs is not configured", async () => {
    const { createApnsTransport } = await import("../../src/modules/live-activities/apns.js");
    Object.assign(config, { liveActivityApnsConfigured: false });
    expect(createApnsTransport()).toBeNull();
  });

  it("posts the payload with provider auth and reuses one session", async () => {
    const { createApnsTransport } = await import("../../src/modules/live-activities/apns.js");
    const transport = createApnsTransport();
    const first = transport?.send(push);
    const session = latest();
    const req = session.requests[0] as FakeRequest;
    expect(req.headers).toMatchObject({
      ":method": "POST",
      ":path": "/3/device/device-token",
      "apns-push-type": "liveactivity",
      "apns-topic": "org.example.app.push-type.liveactivity",
      "apns-priority": "10",
    });
    expect(String(req.headers.authorization)).toMatch(/^bearer .+\..+\..+$/);
    respond(req, 200);
    await expect(first).resolves.toEqual({ status: 200, reason: undefined });
    expect(req.written).toBe(JSON.stringify(push.payload));

    const second = transport?.send(push);
    respond(session.requests[1] as FakeRequest, 200);
    await second;
    expect(http2.connect).toHaveBeenCalledTimes(1);
    transport?.close();
    expect(session.close).toHaveBeenCalled();
  });

  it("opens a new session after the previous one closes", async () => {
    const { createApnsTransport } = await import("../../src/modules/live-activities/apns.js");
    const transport = createApnsTransport();
    const first = transport?.send(push);
    const session = latest();
    respond(session.requests[0] as FakeRequest, 200);
    await first;
    session.emit("close");
    const second = transport?.send(push);
    expect(http2.connect).toHaveBeenCalledTimes(2);
    respond(latest().requests[0] as FakeRequest, 200);
    await second;
  });

  it("forgets a session that errors without throwing", async () => {
    const { createApnsTransport } = await import("../../src/modules/live-activities/apns.js");
    const transport = createApnsTransport();
    const first = transport?.send(push);
    const session = latest();
    respond(session.requests[0] as FakeRequest, 200);
    await first;
    session.emit("error", new Error("socket hang up"));
    const second = transport?.send(push);
    expect(http2.connect).toHaveBeenCalledTimes(2);
    respond(latest().requests[0] as FakeRequest, 200);
    await second;
  });

  it("reads the rejection reason and tolerates an unparseable body", async () => {
    const { createApnsTransport } = await import("../../src/modules/live-activities/apns.js");
    const transport = createApnsTransport();
    const rejected = transport?.send(push);
    respond(latest().requests[0] as FakeRequest, 400, '{"reason":"BadDeviceToken"}');
    await expect(rejected).resolves.toEqual({ status: 400, reason: "BadDeviceToken" });

    const garbled = transport?.send(push);
    respond(latest().requests[1] as FakeRequest, 502, "<html>bad gateway");
    await expect(garbled).resolves.toEqual({ status: 502, reason: undefined });
  });

  it("signs a fresh provider token after APNs reports the cached one expired", async () => {
    const { createApnsTransport } = await import("../../src/modules/live-activities/apns.js");
    const transport = createApnsTransport();
    const first = transport?.send(push);
    const session = latest();
    const firstAuth = (session.requests[0] as FakeRequest).headers.authorization;
    respond(session.requests[0] as FakeRequest, 403, '{"reason":"ExpiredProviderToken"}');
    await first;
    vi.useFakeTimers({ now: Date.now() + 1000, toFake: ["Date"] });
    try {
      const second = transport?.send(push);
      const secondAuth = (session.requests[1] as FakeRequest).headers.authorization;
      expect(secondAuth).not.toBe(firstAuth);
      respond(session.requests[1] as FakeRequest, 200);
      await second;
    } finally {
      vi.useRealTimers();
    }
  });

  it("rejects when the request cannot be created and when the stream fails or times out", async () => {
    const { createApnsTransport } = await import("../../src/modules/live-activities/apns.js");
    const transport = createApnsTransport();

    const failing = transport?.send(push);
    const session = latest();
    (session.requests[0] as FakeRequest).emit("error", new Error("ECONNRESET"));
    await expect(failing).rejects.toThrow("ECONNRESET");

    const slow = transport?.send(push);
    const slowReq = session.requests[1] as FakeRequest;
    slowReq.timeoutHandler?.();
    await expect(slow).rejects.toThrow("APNs request timed out");

    session.request = () => {
      throw new Error("session destroyed");
    };
    await expect(transport?.send(push)).rejects.toThrow("session destroyed");
  });
});
