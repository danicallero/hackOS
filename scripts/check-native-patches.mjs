// #1904: iOS builds link prebuilt React Native and Expo binaries, so a patch to their native code
// is applied in node_modules and never compiled. It only reaches the app when the package is
// built from source.
import { readdirSync, readFileSync } from "node:fs";
import { join, resolve } from "node:path";

const repoRoot = resolve(process.argv[2] ?? resolve(import.meta.dirname, ".."));
const read = (path) => readFileSync(join(repoRoot, path), "utf8");

const { expo } = JSON.parse(read("apps/mobile/app.json"));
const mobilePackage = JSON.parse(read("apps/mobile/package.json"));

const [, buildProperties = {}] =
  (expo.plugins ?? []).find((plugin) => plugin[0] === "expo-build-properties") ?? [];
const reactNativeFromSource =
  buildProperties.ios?.buildReactNativeFromSource ??
  buildProperties.buildReactNativeFromSource ??
  false;
const fromSource = (mobilePackage.expo?.autolinking?.ios?.buildFromSource ?? []).map(
  (pattern) => new RegExp(`^${pattern}$`),
);

const packageOf = (patch) =>
  patch
    .replace(/\.patch$/, "")
    .replace(/(?<=.)@[^@]*$/, "")
    .replace("__", "/");

const iosSources = (patch) =>
  [...read(`patches/${patch}`).matchAll(/^(?:---|\+\+\+) [ab]\/(.+)$/gm)]
    .map(([, file]) => file)
    .filter(
      (file) =>
        /\.(?:h|hpp|m|mm|c|cc|cpp|swift)$/.test(file) && !/^(?:android|ReactAndroid)\//.test(file),
    );

const violations = [];
for (const patch of readdirSync(join(repoRoot, "patches")).filter((name) =>
  name.endsWith(".patch"),
)) {
  // Expo builds every module from source once React Native is.
  if (reactNativeFromSource) break;
  const files = [...new Set(iosSources(patch))];
  if (files.length === 0) continue;
  const name = packageOf(patch);
  if (name === "react-native") {
    violations.push(
      `patches/${patch} changes ${files.join(", ")}, but iOS uses the prebuilt React Native. Fix it outside React Native's native code, or set ios.buildReactNativeFromSource in app.json.`,
    );
  } else if (!fromSource.some((pattern) => pattern.test(name))) {
    violations.push(
      `patches/${patch} changes ${files.join(", ")}, but Expo may link a prebuilt ${name}. Add "${name}" to expo.autolinking.ios.buildFromSource in apps/mobile/package.json.`,
    );
  }
}

if (violations.length) {
  console.error(`Patches that never reach the iOS app (#1904):\n${violations.join("\n")}`);
  process.exit(1);
}
console.log("Native patches: every patched iOS package is built from source.");
