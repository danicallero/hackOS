// #1904: iOS builds link prebuilt React Native and Expo binaries, so a patch to their native code
// is applied in node_modules and never compiled. It only reaches the app when the package is
// built from source.
import { readdirSync, readFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const packageOf = (patch) =>
  patch
    .replace(/\.patch$/, "")
    .replace(/(?<=.)@[^@]*$/, "")
    .replace("__", "/");

const iosSources = (contents) => {
  const files = [...contents.matchAll(/^(?:---|\+\+\+) [ab]\/(.+)$/gm)].map(([, file]) => file);
  return [...new Set(files)].filter(
    (file) =>
      /\.(?:h|hpp|m|mm|c|cc|cpp|swift)$/.test(file) && !/^(?:android|ReactAndroid)\//.test(file),
  );
};

/** `patches` maps each file name in `patches/` to its contents. */
export function unreachablePatches({ appConfig, mobilePackage, patches }) {
  const [, buildProperties = {}] =
    (appConfig.expo.plugins ?? []).find((plugin) => plugin[0] === "expo-build-properties") ?? [];
  // Expo builds every module from source once React Native is.
  if (
    buildProperties.ios?.buildReactNativeFromSource ??
    buildProperties.buildReactNativeFromSource ??
    false
  )
    return [];
  const fromSource = (mobilePackage.expo?.autolinking?.ios?.buildFromSource ?? []).map(
    (pattern) => new RegExp(`^${pattern}$`),
  );

  return Object.entries(patches).flatMap(([patch, contents]) => {
    const files = iosSources(contents);
    if (files.length === 0) return [];
    const name = packageOf(patch);
    const changed = `patches/${patch} changes ${files.join(", ")}`;
    if (name === "react-native")
      return [
        `${changed}, but iOS uses the prebuilt React Native. Fix it outside React Native's native code, or set ios.buildReactNativeFromSource in app.json.`,
      ];
    if (fromSource.some((pattern) => pattern.test(name))) return [];
    return [
      `${changed}, but Expo may link a prebuilt ${name}. Add "${name}" to expo.autolinking.ios.buildFromSource in apps/mobile/package.json.`,
    ];
  });
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const repoRoot = resolve(import.meta.dirname, "..");
  const read = (path) => readFileSync(join(repoRoot, path), "utf8");
  const violations = unreachablePatches({
    appConfig: JSON.parse(read("apps/mobile/app.json")),
    mobilePackage: JSON.parse(read("apps/mobile/package.json")),
    patches: Object.fromEntries(
      readdirSync(join(repoRoot, "patches"))
        .filter((name) => name.endsWith(".patch"))
        .map((name) => [name, read(`patches/${name}`)]),
    ),
  });
  if (violations.length) {
    console.error(`Patches that never reach the iOS app (#1904):\n${violations.join("\n")}`);
    process.exit(1);
  }
  console.log("Native patches: every patched iOS package is built from source.");
}
