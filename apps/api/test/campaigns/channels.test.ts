import "./env.js";
import { CAPABILITIES } from "@hackos/shared/capabilities";
import { beforeEach, describe, expect, it } from "vitest";
import { config } from "../../src/config.js";
import { pool } from "../../src/db/pool.js";
import { invalidateSharedCache } from "../../src/lib/shared-cache.js";
import { asUser, createUserWithCapabilities, useTestApp } from "../helpers.js";
import { FAKE_PROFILE, zernioError } from "./fake-social-provider.js";
import { useFakeSocialProvider, useSecondPublisher } from "./social-fixtures.js";

const getApp = useTestApp();
const fake = useFakeSocialProvider();
let reader: Record<string, string>;

beforeEach(async () => {
  reader = asUser(await createUserWithCapabilities([CAPABILITIES.CAMPAIGNS_READ]));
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
      unavailable: [],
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
    expect((await read(asUser(reviewer))).json()).toEqual({ items: [], unavailable: [] });
    expect(fake.received).toHaveLength(0);
  });
});

describe("social channels of several providers (#1420)", () => {
  const second = useSecondPublisher();
  const named = async () => {
    const { items, unavailable } = (await read()).json();
    return { names: items.map(({ name }: { name: string }) => name), unavailable };
  };

  beforeEach(() => {
    fake.connect({ displayName: "On Instagram" });
    second.connect({ platform: "twitter", displayName: "On X" });
  });

  it("lists them together, each network from the provider that publishes there", async () => {
    fake.connect({ platform: "twitter", displayName: "X at the other one" });
    expect(await named()).toEqual({ names: ["On Instagram", "On X"], unavailable: [] });
  });

  it("keeps the others when one fails, and says which networks are missing", async () => {
    second.failNext("GET /accounts", zernioError(500, "internal_error"));
    expect(await named()).toEqual({
      names: ["On Instagram"],
      unavailable: [{ networks: ["x"], code: "social_provider_unavailable" }],
    });
    config.ZERNIO_API_KEY = "sk_revoked_value";
    await invalidateSharedCache("social-channels");
    expect(await named()).toEqual({
      names: ["On X"],
      unavailable: [
        {
          networks: ["instagram", "linkedin"],
          code: "social_provider_refused",
          variable: "ZERNIO_API_KEY",
        },
      ],
    });
  });

  it("says nothing about one that is not set up", async () => {
    config.ZERNIO_API_KEY = undefined;
    expect(await named()).toEqual({ names: ["On X"], unavailable: [] });
  });

  it("fails when every one that is set up does", async () => {
    config.ZERNIO_API_KEY = undefined;
    second.failNext("GET /accounts", zernioError(500, "internal_error"));
    const res = await read();
    expect(res.statusCode).toBe(503);
    expect(res.json().error.details).toEqual({ code: "social_provider_unavailable" });
  });
});
