import { describe, expect, it, vi } from "vitest";

// Compose supplies an empty value for the unset optional secret, which must be in place before
// importing config.
process.env.REVIEW_FIXTURE_PASSWORD = "";
delete process.env.LOG_EXPO_PUSH_TICKETS;
delete process.env.LOG_EXPO_PUSH_UNSAFE_DEBUG;
// #966: Compose passes the optional APNs settings as "" too.
process.env.APNS_KEY_ID = "";
process.env.APNS_AUTH_KEY_P8 = "";
process.env.APNS_BUNDLE_ID = "";
process.env.LIVE_ACTIVITY_LEAD_MINUTES = "";
process.env.LIVE_ACTIVITY_DEADLINE_LEAD_MINUTES = "";
process.env.LIVE_ACTIVITY_ACCREDITATION_LEAD_MINUTES = "";
process.env.LIVE_ACTIVITY_ACCREDITATION_TAIL_MINUTES = "";
// The setup file points them at a closed port, which production refuses (#1420).
process.env.DISCORD_API_URL = "https://discord.com/api/v10";
process.env.ZERNIO_API_URL = "https://api.zernio.com/v2";
const { config } = await import("../src/config.js");

describe("environment config", () => {
  it("treats an empty optional reviewer fixture password as unset (H54)", () => {
    expect(config.REVIEW_FIXTURE_PASSWORD).toBeUndefined();
  });

  it("keeps Expo push ticket logging disabled by default", () => {
    expect(config.logExpoPushTickets).toBe(false);
  });

  it("keeps Expo push-token logging disabled by default", () => {
    expect(config.logExpoPushTokens).toBe(false);
  });

  it("keeps unsafe Expo push debugging disabled by default", () => {
    expect(config.logExpoPushUnsafeDebug).toBe(false);
  });

  it("treats empty Live Activity settings as unset and applies defaults (#966)", () => {
    expect(config.APNS_KEY_ID).toBeUndefined();
    expect(config.liveActivityApnsConfigured).toBe(false);
    expect(config.APNS_BUNDLE_ID).toBe("com.hackudc.os");
    expect(config.LIVE_ACTIVITY_LEAD_MINUTES).toBe(15);
    expect(config.LIVE_ACTIVITY_DEADLINE_LEAD_MINUTES).toBe(180);
    expect(config.LIVE_ACTIVITY_ACCREDITATION_LEAD_MINUTES).toBe(60);
    expect(config.LIVE_ACTIVITY_ACCREDITATION_TAIL_MINUTES).toBe(60);
  });

  // H52
  async function mailConfig(from: string, authFrom: string) {
    vi.resetModules();
    process.env.MAIL_FROM_ADDRESS = from;
    process.env.MAIL_AUTH_FROM_ADDRESS = authFrom;
    const { config: fresh } = await import("../src/config.js");
    return [fresh.MAIL_FROM_ADDRESS, fresh.MAIL_AUTH_FROM_ADDRESS];
  }

  it("uses the auth sender for notifications when only it is set (H52)", async () => {
    expect(await mailConfig("", "auth@example.org")).toEqual([
      "auth@example.org",
      "auth@example.org",
    ]);
  });

  it("uses the notification sender for account mail when only it is set (H52)", async () => {
    expect(await mailConfig("noreply@example.org", "")).toEqual([
      "noreply@example.org",
      "noreply@example.org",
    ]);
  });

  it("keeps both senders when both are set, and defaults when neither is (H52)", async () => {
    expect(await mailConfig("a@example.org", "b@example.org")).toEqual([
      "a@example.org",
      "b@example.org",
    ]);
    expect(await mailConfig("", "")).toEqual(["noreply@hackos.local", "noreply@hackos.local"]);
  });

  it("flags a missing mail sender without failing boot, so api-only processes start (H52)", async () => {
    await mailConfig("", "");
    const { config: fresh } = await import("../src/config.js");
    expect(fresh.mailSenderConfigured).toBe(false);
    await mailConfig("a@example.org", "");
    expect((await import("../src/config.js")).config.mailSenderConfigured).toBe(true);
  });

  // #537
  async function bootWith(nodeEnv: string, secret: string | undefined) {
    vi.resetModules();
    const saved = { env: process.env.NODE_ENV, secret: process.env.BETTER_AUTH_SECRET };
    process.env.NODE_ENV = nodeEnv;
    if (secret === undefined) delete process.env.BETTER_AUTH_SECRET;
    else process.env.BETTER_AUTH_SECRET = secret;
    try {
      return await import("../src/config.js");
    } finally {
      process.env.NODE_ENV = saved.env;
      if (saved.secret === undefined) delete process.env.BETTER_AUTH_SECRET;
      else process.env.BETTER_AUTH_SECRET = saved.secret;
    }
  }

  const strong = "k3Jf9sL0pQx7Zr2WmVb8NcT5yHd1GaE4uIo6";

  it.each(["development", "test"])("keeps the dev secret default in %s (#537)", async (env) => {
    const mod = await bootWith(env, undefined);
    expect(mod.config.BETTER_AUTH_SECRET).toBe("dev-only-secret-change-me");
  });

  it("accepts a strong production secret (#537)", async () => {
    const mod = await bootWith("production", strong);
    expect(mod.config.BETTER_AUTH_SECRET).toBe(strong);
  });

  it.each([
    ["unset (dev default)", undefined],
    ["empty", ""],
    ["the dev placeholder", "dev-only-secret-change-me"],
    ["short", "abc123XYZ"],
    ["a CHANGE_ME placeholder", "CHANGE_ME-CHANGE_ME-CHANGE_ME-CHANGE_ME"],
    ["a repeated character", "a".repeat(40)],
  ])("refuses to boot production with %s secret (#537)", async (_label, secret) => {
    await expect(bootWith("production", secret)).rejects.toThrow(/BETTER_AUTH_SECRET/);
  });

  it.each([
    "DISCORD_API_URL",
    "ZERNIO_API_URL",
  ])("refuses to send a social key to another %s in production (#1420)", async (name) => {
    vi.stubEnv(name, "https://social.example.com/v2");
    await expect(bootWith("production", strong)).rejects.toThrow(name);
    vi.unstubAllEnvs();
  });

  it("leaves social publishing off when Compose passes empty values (#1420)", async () => {
    vi.stubEnv("ZERNIO_API_KEY", "");
    vi.stubEnv("ZERNIO_PROFILE_ID", " ");
    const { config: fresh } = await bootWith("production", strong);
    expect(fresh.ZERNIO_API_KEY).toBeUndefined();
    expect(fresh.ZERNIO_PROFILE_ID).toBeUndefined();
    vi.unstubAllEnvs();
  });

  // H53: audit rows and IP rate limits need the client address behind the proxy.
  it.each([
    ["production", undefined, true],
    ["production", "false", false],
    ["test", undefined, false],
    ["test", "true", true],
  ])("resolves trustProxy for %s with TRUST_PROXY=%s", async (nodeEnv, value, expected) => {
    vi.resetModules();
    vi.stubEnv("NODE_ENV", nodeEnv);
    vi.stubEnv("TRUST_PROXY", value);
    vi.stubEnv("BETTER_AUTH_SECRET", "q8Zr2LxN5vTa9KdW3mYh7PcJ4sGf6BnE1uRo0iXt");
    const { config: fresh } = await import("../src/config.js");
    expect(fresh.trustProxy).toBe(expected);
    vi.unstubAllEnvs();
  });
});
