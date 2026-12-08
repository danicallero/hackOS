import { nativeApplicationVersion, nativeBuildVersion } from "expo-application";
import Constants from "expo-constants";

// Expo config keeps the visible label in sync with the JavaScript bundle;
// nativeApplicationVersion is the fallback for builds without that metadata.
const version = Constants.expoConfig?.version ?? nativeApplicationVersion ?? "unknown";
const commit: unknown = Constants.expoConfig?.extra?.buildCommit;

/** `v1.0.4 (7)`: the version and the native build. */
export const appVersion = nativeBuildVersion
  ? `v${version} (${nativeBuildVersion})`
  : `v${version}`;
/** The short commit app.config.ts embeds at build time, when it is one. */
export const appCommit =
  typeof commit === "string" && /^[a-f0-9]{7,40}$/i.test(commit) ? commit.slice(0, 7) : null;
/** Both as one string, for assistive technology. */
export const appVersionLabel = appCommit ? `${appVersion}, ${appCommit}` : appVersion;
