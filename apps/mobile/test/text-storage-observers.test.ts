import { execFileSync } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const MODULE = join(__dirname, "../modules/text-storage-observers");
const GUARD = join(MODULE, "ios/TextStorageObservers.m");

describe("text storage observers (H55, #1898)", () => {
  it("is linked into the iOS app", () => {
    const autolinking = require.resolve(
      "expo-modules-autolinking/bin/expo-modules-autolinking.js",
      {
        paths: [require.resolve("expo/package.json")],
      },
    );
    const { modules } = JSON.parse(
      execFileSync("node", [autolinking, "resolve", "-p", "apple", "--json"], {
        cwd: join(__dirname, ".."),
        encoding: "utf8",
        stdio: ["ignore", "pipe", "ignore"],
      }),
    );
    expect(modules).toContainEqual(
      expect.objectContaining({
        packageName: "text-storage-observers",
        pods: [expect.objectContaining({ podName: "TextStorageObservers" })],
      }),
    );
  });

  // UIKit only exists on a Mac; the linking check above also runs in CI.
  const onMac = process.platform === "darwin" ? describe : describe.skip;
  onMac("creating a text storage off the main thread", () => {
    let build: string;
    beforeAll(() => {
      build = mkdtempSync(join(tmpdir(), "text-storage-"));
    });
    afterAll(() => rmSync(build, { recursive: true }));

    function probe(name: string, sources: string[]) {
      const sdk = execFileSync("xcrun", ["--sdk", "macosx", "--show-sdk-path"], {
        encoding: "utf8",
      }).trim();
      const binary = join(build, name);
      execFileSync("xcrun", [
        "clang",
        "-fobjc-arc",
        "-fmodules",
        "-Werror",
        "-target",
        `${process.arch === "arm64" ? "arm64" : "x86_64"}-apple-ios17.0-macabi`,
        "-isysroot",
        sdk,
        "-iframework",
        join(sdk, "System/iOSSupport/System/Library/Frameworks"),
        "-framework",
        "UIKit",
        ...sources,
        join(MODULE, "test/probe.m"),
        "-o",
        binary,
      ]);
      return JSON.parse(execFileSync(binary, { encoding: "utf8" }));
    }

    it("waits for the main thread when a freed storage left its observer", () => {
      expect(probe("unguarded", []).blocked).toBe(true);
    }, 60_000);

    it("never waits with the guard, and live observers still run", () => {
      const result = probe("guarded", [GUARD]);
      expect(result.blocked).toBe(false);
      expect(result.reused).toBeGreaterThan(0);
      expect(result.liveCalls).toBe(2);
    }, 60_000);
  });
});
