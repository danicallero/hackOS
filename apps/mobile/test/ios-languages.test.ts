import { execFileSync } from "node:child_process";
import { resolve } from "node:path";
import { LANGS } from "@hackos/shared/locale";

/** expo-dev-launcher adds this one and strips it from release builds. */
const DEVELOPMENT_ONLY = ["NSLocalNetworkUsageDescription"];

const root = resolve(__dirname, "..");
const config = JSON.parse(
  execFileSync(
    process.execPath,
    [require.resolve("expo/bin/cli"), "config", "--type", "introspect", "--json"],
    { cwd: root, encoding: "utf8", env: { ...process.env, NODE_ENV: "development" } },
  ),
) as {
  ios: { infoPlist: Record<string, unknown> };
  locales: Record<string, { ios: Record<string, string> }>;
};

describe("languages the iOS app declares (H7, #1918)", () => {
  it("declares every hackOS language", () => {
    expect(Object.keys(config.locales).sort()).toEqual([...LANGS].sort());
    expect(config.ios.infoPlist.CFBundleAllowMixedLocalizations).toBe(true);
  });

  it.each(LANGS)("translates every permission text any plugin adds (%s)", (language) => {
    const shown = Object.keys(config.ios.infoPlist).filter(
      (key) => key.endsWith("UsageDescription") && !DEVELOPMENT_ONLY.includes(key),
    );
    expect(Object.keys(config.locales[language].ios).sort()).toEqual(shown.sort());
  });
});
