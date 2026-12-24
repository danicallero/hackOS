import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import test from "node:test";

const guard = new URL("./check-native-patches.mjs", import.meta.url).pathname;

function check({ patches, buildFromSource = [], buildProperties = {} }) {
  const root = mkdtempSync(join(tmpdir(), "hackos-native-patches-"));
  const write = (file, contents) => {
    const path = join(root, file);
    mkdirSync(dirname(path), { recursive: true });
    writeFileSync(path, contents);
  };
  write(
    "apps/mobile/app.json",
    JSON.stringify({
      expo: { plugins: ["expo-router", ["expo-build-properties", buildProperties]] },
    }),
  );
  write(
    "apps/mobile/package.json",
    JSON.stringify({ expo: { autolinking: { ios: { buildFromSource } } } }),
  );
  for (const [name, file] of Object.entries(patches))
    write(`patches/${name}`, `--- a/${file}\n+++ b/${file}\n@@ -1 +1 @@\n-a\n+b\n`);
  try {
    return spawnSync(process.execPath, [guard, root], { encoding: "utf8" });
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
}

const scrollView = {
  "react-native@0.86.3.patch": "React/Fabric/Mounting/RCTScrollViewComponentView.mm",
};

test("#1904 rejects a patch to React Native's iOS code while the app uses the prebuilt one", () => {
  const { status, stderr } = check({ patches: scrollView });
  assert.equal(status, 1);
  assert.match(stderr, /RCTScrollViewComponentView\.mm/);
  assert.equal(check({ patches: scrollView, buildFromSource: ["react-native"] }).status, 1);
});

test("#1904 accepts it once React Native is built from source", () => {
  for (const buildProperties of [
    { ios: { buildReactNativeFromSource: true } },
    { buildReactNativeFromSource: true },
  ])
    assert.equal(check({ patches: scrollView, buildProperties }).status, 0);
});

test("#1904 asks for a source build of every other package patched on iOS", () => {
  const patches = { "@expo__ui@57.0.22.patch": "ios/TextView.swift" };
  const { status, stderr } = check({ patches });
  assert.equal(status, 1);
  assert.match(stderr, /Add "@expo\/ui"/);
  assert.equal(check({ patches, buildFromSource: ["@expo/ui"] }).status, 0);
});

test("#1904 ignores JavaScript and Android patches", () => {
  const patches = {
    "react-native@0.86.3.patch": "Libraries/Text/Text.js",
    "expo-widgets@57.0.23.patch": "android/src/main/cpp/widgets.cpp",
  };
  assert.equal(check({ patches }).status, 0);
});
