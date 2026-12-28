import iosPermissionsEn from "@hackos/shared/locales/en/ios-permissions.json";
import iosPermissionsEs from "@hackos/shared/locales/es/ios-permissions.json";
import iosPermissionsGl from "@hackos/shared/locales/gl/ios-permissions.json";
import type { ConfigContext, ExpoConfig } from "expo/config";

// The mobile tsconfig has no @types/node (client bundle), but this file runs in Node.
declare function require(moduleName: "node:fs"): { existsSync(path: string): boolean };
declare function require(moduleName: "node:child_process"): {
  execFileSync(command: string, args: string[], options: { encoding: "utf8" }): string;
};

function buildCommit(): string | undefined {
  const provided = process.env.EAS_BUILD_GIT_COMMIT_HASH ?? process.env.GITHUB_SHA;
  if (provided && /^[a-f0-9]{7,40}$/i.test(provided)) return provided.slice(0, 7);
  try {
    return require("node:child_process")
      .execFileSync("git", ["rev-parse", "--short=7", "HEAD"], { encoding: "utf8" })
      .trim();
  } catch {
    return undefined;
  }
}

const eventWebsiteUrl = process.env.EXPO_PUBLIC_EVENT_WEBSITE_URL ?? "https://os.hackudc.com";
const isDevelopmentBuild = process.env.APP_VARIANT === "development";
/**
 * Unlike a Play bundle, the sideloaded preview APK is not split per device, so it ships
 * only 64-bit ARM with compressed native libraries.
 */
const isPreviewApk = process.env.APP_VARIANT === "preview";

/** Every `production*` profile. EAS sets both variables on its servers and in a `--local` build. */
const isAndroidStoreBuild =
  process.env.EAS_BUILD_PLATFORM === "android" &&
  process.env.EAS_BUILD_PROFILE?.startsWith("production");

type PluginEntry = NonNullable<ExpoConfig["plugins"]>[number];

function withPreviewPackaging(plugin: PluginEntry): PluginEntry {
  if (!isPreviewApk || !Array.isArray(plugin) || plugin[0] !== "expo-build-properties") {
    return plugin;
  }
  const options = (plugin[1] ?? {}) as { android?: Record<string, unknown> };
  return [
    plugin[0],
    {
      ...options,
      android: { ...options.android, buildArchs: ["arm64-v8a"], useLegacyPackaging: true },
    },
  ];
}

/**
 * Automated device runs only (`e2e/mobile`, docs/testing/ui-testing.md): no test can tap past the
 * dev launcher's server list.
 */
const devClientDefaultLauncherUrl = process.env.DEV_CLIENT_DEFAULT_LAUNCHER_URL;

export default function appConfig({ config }: ConfigContext): ExpoConfig {
  const eventWebsiteHost = new URL(eventWebsiteUrl).hostname;
  const configuredGoogleServicesFile =
    process.env.GOOGLE_SERVICES_JSON ?? config.android?.googleServicesFile;
  // Local checkouts have no Firebase file; it is required only when configured (CI/EAS).
  const googleServicesFile = process.env.GOOGLE_SERVICES_JSON
    ? configuredGoogleServicesFile
    : configuredGoogleServicesFile &&
        require("node:fs").existsSync(`${process.cwd()}/${configuredGoogleServicesFile}`)
      ? configuredGoogleServicesFile
      : undefined;
  if (isAndroidStoreBuild && !googleServicesFile) {
    throw new Error(
      "A store build of Android without google-services.json gets no push notifications. Set GOOGLE_SERVICES_JSON to its absolute path (docs/mobile/release.md).",
    );
  }

  return {
    ...config,
    plugins: [
      ...(config.plugins ?? []).map(withPreviewPackaging),
      "expo-font",
      [
        "react-native-nfc-manager",
        {
          // #935: TAG only. Company-tag links are written through the iOS
          // tag-reader session (MifareIOS), which already exposes NDEF; App
          // Store Connect rejects the NDEF reader-session format (SDK 27).
          includeNdefEntitlement: false,
        },
      ],
      ["expo-navigation-bar", { enforceContrast: false }],
      "expo-secure-store",
      "expo-status-bar",
      "expo-web-browser",
      "./plugins/withAndroidGradleMemory.js",
      "./plugins/withAndroidResConfigs.js",
      "./plugins/withAndroidAppleTheme.js",
      "./plugins/withAndroidTextWidth.js",
      "./plugins/withAndroidNfcTagClaim.js",
      "./plugins/withWidgetBundleVersion.js",
      "./plugins/withIosSocialGlyphs.js",
      // #935
      ["./plugins/withAndroidCompanyTagLinks.js", { host: eventWebsiteHost }],
    ],
    extra: { ...config.extra, buildCommit: buildCommit() },
    name: isDevelopmentBuild ? `${config.name} (Debug)` : config.name,
    // H7, #1918
    locales: {
      en: { ios: iosPermissionsEn },
      es: { ios: iosPermissionsEs },
      gl: { ios: iosPermissionsGl },
    },
    ios: {
      ...config.ios,
      bundleIdentifier: isDevelopmentBuild
        ? `${config.ios?.bundleIdentifier}.debug`
        : config.ios?.bundleIdentifier,
      icon: isDevelopmentBuild ? "./assets/icon-ios-debug.icon" : config.ios?.icon,
      // applinks (#935): company-tag links /s/<code>, see the web AASA.
      associatedDomains: [`webcredentials:${eventWebsiteHost}`, `applinks:${eventWebsiteHost}`],
      infoPlist: {
        ...config.ios?.infoPlist,
        ...iosPermissionsEn,
        // iOS has no Galician of its own. Without this its controls ignore the second language
        // written by lib/system-language.ts and fall back to English (#1918).
        CFBundleAllowMixedLocalizations: true,
        ...(devClientDefaultLauncherUrl
          ? {
              DEV_CLIENT_DEFAULT_LAUNCHER_URL: devClientDefaultLauncherUrl,
              // The dev-menu onboarding sheet and its floating action button
              // both render full-screen overlays that swallow taps, so no
              // spec can get past them.
              EXDevMenuIsOnboardingFinished: true,
              EXDevMenuShowFloatingActionButton: false,
              EXDevMenuShowsAtLaunch: false,
              // Detox's synthetic touches otherwise re-open the menu mid-spec.
              EXDevMenuTouchGestureEnabled: false,
              EXDevMenuMotionGestureEnabled: false,
            }
          : {}),
      },
    },
    android: {
      ...config.android,
      package: isDevelopmentBuild ? `${config.android?.package}.debug` : config.android?.package,
      googleServicesFile,
    },
  } as ExpoConfig;
}
