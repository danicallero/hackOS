import { afterAll, afterEach, beforeAll, describe, expect, it } from "vitest";
import type { App } from "../src/app.js";
import { buildTestApp } from "./helpers.js";

const { config } = await import("../src/config.js");
const { mobileClientRequestsTotal } = await import("../src/lib/metrics.js");

let app: App;
const route = "/api/public/client-floor-test";

beforeAll(async () => {
  app = await buildTestApp();
  app.get(
    route,
    { config: { routeAccessPolicy: { kind: "public", anonymousCategory: "public-content" } } },
    async () => ({ ok: true }),
  );
  await app.ready();
});

afterEach(() => {
  config.MOBILE_MIN_BUILD = 0;
  config.MOBILE_MIN_BUILD_IOS = undefined;
  config.MOBILE_MIN_BUILD_ANDROID = undefined;
});

afterAll(async () => {
  await app.close();
});

const get = (headers: Record<string, string> = {}, url = route) =>
  app.inject({ method: "GET", url, headers });

describe("minimum supported mobile build (#999)", () => {
  it("lets every build through while the floor is disabled", async () => {
    expect((await get({ "x-hackos-build": "1" })).statusCode).toBe(200);
    expect((await get({ "expo-origin": "hackos://" })).statusCode).toBe(200);
  });

  it("answers 426 upgrade_required to a build below the floor", async () => {
    config.MOBILE_MIN_BUILD = 10;
    const res = await get({ "x-hackos-build": "9" });
    expect(res.statusCode).toBe(426);
    expect(res.json()).toEqual({
      error: {
        code: "upgrade_required",
        message: expect.any(String),
        details: { minBuild: 10, build: 9 },
      },
    });
  });

  it("serves the floor build and newer ones normally", async () => {
    config.MOBILE_MIN_BUILD = 10;
    expect((await get({ "x-hackos-build": "10" })).statusCode).toBe(200);
    expect((await get({ "x-hackos-build": "11" })).statusCode).toBe(200);
  });

  it("treats installed builds that predate the header as below the floor", async () => {
    config.MOBILE_MIN_BUILD = 10;
    const res = await get({ "expo-origin": "hackos://" });
    expect(res.statusCode).toBe(426);
    expect(res.json().error.details).toEqual({ minBuild: 10, build: 0 });
    expect((await get({ "x-hackos-build": "not-a-number" })).statusCode).toBe(426);
  });

  it("never blocks web or tooling requests, nor the health probes", async () => {
    config.MOBILE_MIN_BUILD = 10;
    expect((await get()).statusCode).toBe(200);
    expect((await get({ "x-hackos-build": "1" }, "/healthz")).statusCode).toBe(200);
  });

  it("counts requests per reported build and outcome", async () => {
    config.MOBILE_MIN_BUILD = 10;
    mobileClientRequestsTotal.reset();
    await get({ "x-hackos-build": "7" });
    await get({ "x-hackos-build": "12" });
    await get({ "expo-origin": "hackos://" });
    const samples = (await mobileClientRequestsTotal.get()).values.map((v) => ({
      ...v.labels,
      value: v.value,
    }));
    expect(samples).toEqual(
      expect.arrayContaining([
        { platform: "unknown", build: "7", outcome: "rejected", value: 1 },
        { platform: "unknown", build: "12", outcome: "allowed", value: 1 },
        { platform: "unknown", build: "unreported", outcome: "rejected", value: 1 },
      ]),
    );
  });

  it("compares each platform's build with its own minimum", async () => {
    config.MOBILE_MIN_BUILD_IOS = 200;
    config.MOBILE_MIN_BUILD_ANDROID = 20;
    const old = await get({ "x-hackos-build": "150", "x-hackos-platform": "ios" });
    expect(old.statusCode).toBe(426);
    expect(old.json().error.details).toEqual({ minBuild: 200, build: 150, platform: "ios" });
    // The same number is current on Android, where builds are counted separately.
    expect(
      (await get({ "x-hackos-build": "150", "x-hackos-platform": "android" })).statusCode,
    ).toBe(200);
    expect((await get({ "x-hackos-build": "19", "x-hackos-platform": "android" })).statusCode).toBe(
      426,
    );
    expect((await get({ "x-hackos-build": "200", "x-hackos-platform": "ios" })).statusCode).toBe(
      200,
    );
  });

  it("falls back to the shared minimum for a platform without its own and for builds that do not say", async () => {
    config.MOBILE_MIN_BUILD = 10;
    config.MOBILE_MIN_BUILD_IOS = 200;
    expect((await get({ "x-hackos-build": "9", "x-hackos-platform": "android" })).statusCode).toBe(
      426,
    );
    expect((await get({ "x-hackos-build": "10", "x-hackos-platform": "android" })).statusCode).toBe(
      200,
    );
    expect((await get({ "x-hackos-build": "9" })).statusCode).toBe(426);
    expect((await get({ "x-hackos-build": "50", "x-hackos-platform": "windows" })).statusCode).toBe(
      200,
    );
  });

  it("lets a platform's own minimum be lower than the shared one", async () => {
    config.MOBILE_MIN_BUILD = 100;
    config.MOBILE_MIN_BUILD_ANDROID = 0;
    expect((await get({ "x-hackos-build": "5", "x-hackos-platform": "android" })).statusCode).toBe(
      200,
    );
    expect((await get({ "x-hackos-build": "5", "x-hackos-platform": "ios" })).statusCode).toBe(426);
  });

  it("tells the platform from the app's user-agent when the header is missing", async () => {
    config.MOBILE_MIN_BUILD = 0;
    config.MOBILE_MIN_BUILD_IOS = 200;
    config.MOBILE_MIN_BUILD_ANDROID = 20;
    const withAgent = (build: string, agent: string) =>
      get({ "x-hackos-build": build, "user-agent": agent });
    expect((await withAgent("150", "hackOS/150 (iPhone 15 Pro; iOS 18.1)")).statusCode).toBe(426);
    expect((await withAgent("150", "hackOS/150 (iPad; iPadOS 18.1)")).statusCode).toBe(426);
    expect((await withAgent("150", "hackOS/150 (Samsung SM-G991B; Android 14)")).statusCode).toBe(
      200,
    );
    expect((await withAgent("19", "hackOS/19 (Pixel 8; Android 15)")).statusCode).toBe(426);
    expect(
      (await withAgent("150", "hackOS/150 CFNetwork/1498.700.2 Darwin/23.6.0")).statusCode,
    ).toBe(426);
    expect((await withAgent("19", "okhttp/4.12.0")).statusCode).toBe(426);
    // Nothing identifies the store: only the shared minimum can apply.
    expect((await withAgent("5", "curl/8.4.0")).statusCode).toBe(200);
  });

  it("prefers the platform header over the user-agent", async () => {
    config.MOBILE_MIN_BUILD_IOS = 200;
    config.MOBILE_MIN_BUILD_ANDROID = 0;
    const res = await get({
      "x-hackos-build": "150",
      "x-hackos-platform": "ios",
      "user-agent": "hackOS/150 (Pixel 8; Android 15)",
    });
    expect(res.statusCode).toBe(426);
  });

  it("reads the build from the app's user-agent when the header is missing", async () => {
    config.MOBILE_MIN_BUILD = 192;
    const agent = (build: number) => `hackOS/${build} (iPhone 15 Pro; iOS 18.1)`;
    expect((await get({ "expo-origin": "hackos://", "user-agent": agent(196) })).statusCode).toBe(
      200,
    );
    const old = await get({ "expo-origin": "hackos://", "user-agent": agent(171) });
    expect(old.statusCode).toBe(426);
    expect(old.json().error.details).toMatchObject({ minBuild: 192, build: 171 });
    // The header wins when both are present.
    expect((await get({ "x-hackos-build": "196", "user-agent": agent(171) })).statusCode).toBe(200);
  });
});
