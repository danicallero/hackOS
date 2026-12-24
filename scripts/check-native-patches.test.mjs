import assert from "node:assert/strict";
import test from "node:test";
import { unreachablePatches } from "./check-native-patches.mjs";

const check = ({ patches, buildFromSource = [], buildProperties = {} }) =>
  unreachablePatches({
    appConfig: { expo: { plugins: ["expo-router", ["expo-build-properties", buildProperties]] } },
    mobilePackage: { expo: { autolinking: { ios: { buildFromSource } } } },
    patches: Object.fromEntries(
      Object.entries(patches).map(([name, file]) => [
        name,
        `--- a/${file}\n+++ b/${file}\n@@ -1 +1 @@\n-a\n+b\n`,
      ]),
    ),
  });

const scrollView = {
  "react-native@0.86.3.patch": "React/Fabric/Mounting/RCTScrollViewComponentView.mm",
};

test("#1904 rejects a patch to React Native's iOS code while the app uses the prebuilt one", () => {
  assert.match(check({ patches: scrollView }).join(), /RCTScrollViewComponentView\.mm/);
  assert.equal(check({ patches: scrollView, buildFromSource: ["react-native"] }).length, 1);
});

test("#1904 accepts it once React Native is built from source", () => {
  for (const buildProperties of [
    { ios: { buildReactNativeFromSource: true } },
    { buildReactNativeFromSource: true },
  ])
    assert.deepEqual(check({ patches: scrollView, buildProperties }), []);
});

test("#1904 asks for a source build of every other package patched on iOS", () => {
  const patches = { "@expo__ui@57.0.22.patch": "ios/TextView.swift" };
  assert.match(check({ patches }).join(), /Add "@expo\/ui"/);
  assert.deepEqual(check({ patches, buildFromSource: ["@expo/ui"] }), []);
});

test("#1904 ignores JavaScript and Android patches", () => {
  const patches = {
    "react-native@0.86.3.patch": "Libraries/Text/Text.js",
    "expo-widgets@57.0.23.patch": "android/src/main/cpp/widgets.cpp",
  };
  assert.deepEqual(check({ patches }), []);
});
