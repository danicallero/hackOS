import { describe, expect, it, vi } from "vitest";

// Compose supplies an empty value when the optional fixture secret is unset.
// Import config only after setting that value so this exercises boot parsing.
process.env.REVIEW_FIXTURE_PASSWORD = "";
delete process.env.LOG_EXPO_PUSH_TICKETS;
delete process.env.LOG_EXPO_PUSH_UNSAFE_DEBUG;
// #966: Compose passes the optional APNs Live Activity settings as "" too.
process.env.APNS_KEY_ID = "";
process.env.APNS_AUTH_KEY_P8 = "";
process.env.APNS_BUNDLE_ID = "";
process.env.LIVE_ACTIVITY_LEAD_MINUTES = "";
process.env.LIVE_ACTIVITY_DEADLINE_LEAD_MINUTES = "";
process.env.LIVE_ACTIVITY_ACCREDITATION_LEAD_MINUTES = "";
process.env.LIVE_ACTIVITY_ACCREDITATION_TAIL_MINUTES = "";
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

  // H52: either sender address alone is enough; the unset one mirrors it.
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

  it("refuses to boot in production without any mail sender (H52)", async () => {
    const nodeEnv = process.env.NODE_ENV;
    vi.resetModules();
    process.env.NODE_ENV = "production";
    process.env.MAIL_FROM_ADDRESS = "";
    process.env.MAIL_AUTH_FROM_ADDRESS = "";
    try {
      await expect(import("../src/config.js")).rejects.toThrow(/MAIL_FROM_ADDRESS/);
    } finally {
      process.env.NODE_ENV = nodeEnv;
    }
  });
});
