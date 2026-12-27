import "./env.js";
import { CAPABILITIES } from "@hackos/shared/capabilities";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { config } from "../../src/config.js";
import { pool } from "../../src/db/pool.js";
import { invalidateSharedCache } from "../../src/lib/shared-cache.js";
import { asUser, createUserWithCapabilities, useTestApp } from "../helpers.js";
import { FAKE_PROFILE, FakeSocialProvider, zernioError } from "./fake-social-provider.js";

const getApp = useTestApp();
const fake = new FakeSocialProvider();
let reader: Record<string, string>;

beforeAll(() => fake.start());
afterAll(() => fake.stop());
beforeEach(async () => {
  fake.reset();
  await invalidateSharedCache("social-channels");
  const { apiUrl, apiKey, profileId } = fake.settings();
  config.ZERNIO_API_URL = apiUrl;
  config.ZERNIO_API_KEY = apiKey;
  config.ZERNIO_PROFILE_ID = profileId;
  config.WEB_URL = `http://${FAKE_PROFILE.name}`;
  reader = asUser(await createUserWithCapabilities([CAPABILITIES.CAMPAIGNS_READ]));
  const logged = vi.spyOn(console, "error").mockImplementation(() => undefined);
  return () => logged.mockRestore();
});

async function read(headers = reader) {
  return (await getApp()).inject({ method: "GET", url: "/api/campaigns/channels", headers });
}

describe("social channels (#1420)", () => {
  it("shows which accounts are connected and which need reconnecting", async () => {
    fake.connect();
    fake.connect({ platform: "twitter", displayName: null, needsReconnection: true });
    fake.connect({ platform: "linkedin", status: "disconnected", isActive: false });
    fake.connect({ platform: "linkedin", displayName: "Restricted", platformStatus: "restricted" });
    const res = await read();
    expect(res.statusCode).toBe(200);
    expect(res.json()).toEqual({
      items: [
        { id: "account-1", network: "instagram", name: "Example Hackathon", status: "connected" },
        { id: "account-2", network: "x", name: "examplehack", status: "needs_reconnection" },
        {
          id: "account-3",
          network: "linkedin",
          name: "Example Hackathon",
          status: "needs_reconnection",
        },
        { id: "account-4", network: "linkedin", name: "Restricted", status: "needs_reconnection" },
      ],
    });
    const query = Object.fromEntries(fake.requests("GET /accounts")[0]?.query ?? []);
    expect(query).toMatchObject({ profileId: FAKE_PROFILE.id, include: "profile" });
  });

  it("asks the provider once for several readers, also when it fails", async () => {
    fake.connect();
    await Promise.all([read(), read(), read()]);
    await read();
    expect(fake.requests("GET /accounts")).toHaveLength(1);

    await invalidateSharedCache("social-channels");
    const wait = { ...zernioError(429, "rate_limited"), headers: { "retry-after": "30" } };
    fake.failNext("GET /accounts", wait);
    for (const res of [await read(), await read()]) {
      expect(res.statusCode).toBe(503);
      expect(res.headers["retry-after"]).toBe("30");
      expect(res.json().error.details).toEqual({ code: "social_provider_unavailable" });
    }
    expect(fake.requests("GET /accounts")).toHaveLength(2);
  });

  it.each([
    "ZERNIO_API_KEY",
    "ZERNIO_PROFILE_ID",
  ] as const)("is off without %s and names it", async (variable) => {
    config[variable] = undefined;
    const res = await read();
    expect(res.statusCode).toBe(503);
    expect(res.json().error.details).toEqual({
      code: "social_provider_not_configured",
      variable,
    });
    expect(fake.received).toHaveLength(0);
  });

  it("refuses the values of another environment without showing its accounts", async () => {
    fake.connect({
      displayName: "Real account",
      profile: { id: FAKE_PROFILE.id, name: "os.example.com" },
    });
    const res = await read();
    expect(res.statusCode).toBe(503);
    expect(res.json().error.details).toEqual({
      code: "social_provider_refused",
      variable: "ZERNIO_PROFILE_ID",
    });
    expect(res.body).not.toContain("Real account");
  });

  it("names a key the provider refuses, never its value", async () => {
    config.ZERNIO_API_KEY = "sk_revoked_value";
    const res = await read();
    expect(res.json().error.details).toEqual({
      code: "social_provider_refused",
      variable: "ZERNIO_API_KEY",
    });
    expect(res.body).not.toContain("sk_revoked_value");
  });

  it("needs the capability to read campaigns", async () => {
    const other = await createUserWithCapabilities([CAPABILITIES.CAMPAIGNS_WRITE]);
    expect((await read(asUser(other))).statusCode).toBe(403);
    expect((await read({})).statusCode).toBe(401);
  });

  it("shows no real account to a review account (H54)", async () => {
    fake.connect();
    const reviewer = await createUserWithCapabilities([CAPABILITIES.CAMPAIGNS_READ]);
    await pool.query("UPDATE users SET is_test_account = true WHERE id = $1", [reviewer]);
    expect((await read(asUser(reviewer))).json()).toEqual({ items: [] });
    expect(fake.received).toHaveLength(0);
  });
});
