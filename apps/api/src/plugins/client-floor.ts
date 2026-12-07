import type { FastifyInstance, FastifyRequest } from "fastify";
import fp from "fastify-plugin";
import { config } from "../config.js";
import { UpgradeRequiredError } from "../lib/errors.js";
import { observeMobileClient } from "../lib/metrics.js";
import { isProbePath, pathOf } from "../lib/request-path.js";

/** Sent by the mobile app on every request: the native build number (#999). */
export const BUILD_HEADER = "x-hackos-build";
/** Which store that build number belongs to: iOS and Android number builds independently (#999). */
export const PLATFORM_HEADER = "x-hackos-platform";

export type MobilePlatform = "ios" | "android";

/**
 * The installed mobile build behind a request, or null when it does not come
 * from the app. Web and tooling never send the header. Builds that predate it
 * still carry Better Auth's `expo-origin` header, so they count as build 0
 * and fall below any configured floor.
 */
export function mobileBuildOf(req: FastifyRequest): number | null {
  const raw = req.headers[BUILD_HEADER];
  if (typeof raw === "string" && /^\d{1,7}$/.test(raw.trim())) return Number(raw);
  // The app's own user-agent (`hackOS/196 (…)`) carries the same number; a
  // request that lost the header still says which build it is.
  const agent = req.headers["user-agent"];
  const fromAgent = typeof agent === "string" ? /^hackOS\/(\d{1,7})\b/.exec(agent)?.[1] : undefined;
  if (fromAgent) return Number(fromAgent);
  return req.headers["expo-origin"] !== undefined || raw !== undefined ? 0 : null;
}

/**
 * The store the build was compiled for: the `X-HackOS-Platform` header when
 * sent; otherwise the app's own user-agent (`hackOS/201 (iPhone 15; iOS 18.1)`,
 * sent by every release since the Active devices list, H4) or the networking
 * stack's default one (CFNetwork on iOS, okhttp on Android). Null when none
 * says.
 */
export function mobilePlatformOf(req: FastifyRequest): MobilePlatform | null {
  const raw = req.headers[PLATFORM_HEADER];
  const value = typeof raw === "string" ? raw.trim().toLowerCase() : "";
  if (value === "ios" || value === "android") return value;
  const agent = req.headers["user-agent"];
  if (typeof agent !== "string") return null;
  const system = /^hackOS\/\d+ \([^)]*;\s*(iOS|iPadOS|Android)\b/i.exec(agent)?.[1]?.toLowerCase();
  if (system) return system === "android" ? "android" : "ios";
  if (/\b(CFNetwork|Darwin)\//.test(agent)) return "ios";
  if (/\bokhttp\//i.test(agent)) return "android";
  return null;
}

/** The platform's own minimum when set, otherwise the shared `MOBILE_MIN_BUILD`. */
export function minBuildFor(platform: MobilePlatform | null): number {
  const own =
    platform === "ios"
      ? config.MOBILE_MIN_BUILD_IOS
      : platform === "android"
        ? config.MOBILE_MIN_BUILD_ANDROID
        : undefined;
  return own ?? config.MOBILE_MIN_BUILD;
}

/**
 * Reject mobile builds below the minimum for their platform with
 * `426 upgrade_required` so the app can show its blocking update screen
 * (#999). Runs before any route work; probes and metrics stay reachable.
 */
export const clientFloorPlugin = fp(async (app: FastifyInstance) => {
  app.addHook("onRequest", async (req) => {
    const build = mobileBuildOf(req);
    if (build === null) return;
    const requestPath = pathOf(req.url);
    if (isProbePath(requestPath)) return;
    const platform = mobilePlatformOf(req);
    const minBuild = minBuildFor(platform);
    const reported = build > 0;
    const label = reported ? String(build) : "unreported";
    if (build < minBuild) {
      observeMobileClient(platform ?? "unknown", label, "rejected");
      throw new UpgradeRequiredError({ minBuild, build, ...(platform ? { platform } : {}) });
    }
    observeMobileClient(platform ?? "unknown", label, "allowed");
  });
});
