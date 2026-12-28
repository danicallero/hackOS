# Mobile builds and release

Runbook for `apps/mobile`, split by who needs it and when. App feature
documentation is in [`mobile.md`](./mobile.md).

- [Local development and builds](./mobile-dev-setup.md) — accounts and
  tools, installing and running the stack, Expo project setup, EAS
  environments, build profiles, prebuild, compiling and running locally, and
  EAS preview/production builds. Read this day-to-day.
- [Signing, push, and Wallet credentials](./mobile-credentials.md) —
  certificates and keys, obtained once per environment, not per build,
  including the Live Activities widget extension target
  (`com.hackudc.os.ExpoWidgetsTarget`), its App Group
  `group.com.hackudc.os` and the APNs key for Live Activity pushes (#966).
- [Store release](./mobile-store-release.md) — icons and store artwork,
  privacy/permission declarations, store records, submission, and the
  release checklist. Read this only when shipping a build.

## Minimum supported build

The app sends its native build number (`expo-application`
`nativeBuildVersion`: iOS `CFBundleVersion`, Android `versionCode`; EAS assigns
it with remote versioning) as `X-HackOS-Build`, and its platform (`ios` or
`android`) as `X-HackOS-Platform`, on every API request and realtime stream
(#999). iOS and Android number their builds independently, so each store has
its own floor: `MOBILE_MIN_BUILD_IOS` and `MOBILE_MIN_BUILD_ANDROID`. The
platform comes from that header and, for releases that predate it, from the
app's own user-agent (`hackOS/201 (iPhone 15; iOS 18.1)`, sent since the
Active devices list, H4) or the networking stack's default one (CFNetwork on
iOS, okhttp on Android). A build is compared with its platform's floor, falling
back to `MOBILE_MIN_BUILD` when that is unset or empty or when nothing
identifies the platform. The API rejects mobile requests below the applicable floor with
`426` and `{"error":{"code":"upgrade_required","details":{"minBuild","build","platform"?}}}`;
the app then shows a blocking update screen that opens the store. Web and
tooling never send the header and are unaffected. Installed builds that predate
the header are recognized by Better Auth's `expo-origin` header and count as
build 0, so any floor above 0 blocks them. `0` (default) disables the floor.

To raise the floor:

1. Release the build that should become the minimum and wait for store approval
   and rollout; note its build number in the store candidate record.
2. Check `hackos_mobile_client_requests_total{platform,build,outcome}` on
   `/metrics`: `build="unreported"` are pre-header installs; `outcome="rejected"`
   shows who a given floor would lock out (set the floor in staging first).
   `platform="unknown"` are builds nothing identifies, which only
   `MOBILE_MIN_BUILD` can reach. At most 64 distinct platform/build pairs are
   labeled, the rest fall into `other`.
3. Set the floor for each store (`MOBILE_MIN_BUILD_IOS`,
   `MOBILE_MIN_BUILD_ANDROID`) in the deployment environment and restart the
   API; it applies to installs already in the field too.
   Do it before event day and leave store-review lead time.
4. Record the floor below. Only once it passes a build may the installed-client
   surfaces tied to that build be deleted (legacy SSE endpoints after the #892
   build, `DirectoryEntry.project` after the #935 build, the empty `revoked*`
   scanner snapshot fields and mobile storage migrations after theirs).

The update button opens the Play Store listing on Android and the App Store
page on iOS. The iOS record (`6790912214`, the same value as `ascAppId` in
`eas.json`) is built in; a deployment with its own app sets
`EXPO_PUBLIC_IOS_APP_STORE_ID` at build time, and a value that is not a number
falls back to the event website.

| Floor | Platform | Build | Store version | Date | Retires |
| --- | --- | --- | --- | --- | --- |
| 0 | — | — | — | — | nothing yet |

## Android APK download

The web's "Download APK" link (`APP_STORE_LINKS.apk`) serves `hackos.apk` from
the GitHub release tagged `android-apk`, which is never marked latest. It is
for phones without Google Play, so we build it and sign it with our own upload
key. Never publish the APK that Play Console generates.

The `production-android-both` profile builds the AAB for Play and this APK in
one run, from the same commit and with the same `versionCode`. To build on your
own machine instead of EAS's servers, from `apps/mobile`, with JDK 17:

```sh
GOOGLE_SERVICES_JSON=<absolute path of google-services.json> \
EAS_LOCAL_BUILD_ARTIFACTS_DIR=<output folder> pnpm dlx eas-cli@latest build \
  --local --platform android --profile production-android-both
```

EAS supplies the signing key, but a `--local` build does not get its
`google-services.json`: pass yours, or the build stops, as the app would get no
push notifications without it. Before uploading, check that the
signature matches the published APK, or installed copies cannot update:

```sh
apksigner verify --print-certs hackos.apk
gh release upload android-apk hackos.apk --clobber
```

Then update the version and SHA-256 in the release notes
(`gh release edit android-apk --notes …`). An APK older than
`MOBILE_MIN_BUILD_ANDROID` is rejected by the API, so upload before raising the
floor.

Play signs its copy with another key, so Android does not install one over the
other. Moving between the Play app and this APK means uninstalling first.

## No AVIF decoder on iOS

`expo-image` runs with `disableLibdav1d` (`app.json`), which saves about 4 MB
installed. The flag only applies to a source build, so
`expo.autolinking.ios.buildFromSource` in `package.json` lists `ExpoImage`:
the precompiled pod bundles the decoder. Both entries go together.

The iOS app therefore cannot show AVIF images. The API takes PNG, JPEG and
WebP uploads; an external AVIF URL would not render.

## Android dependency locking

`apps/mobile/modules/live-updates/android` has no Gradle dependency lockfile
(`gradle.lockfile`) or `gradle/verification-metadata.xml`, deliberately (#1116).
The module is not a standalone Gradle project: it has no `settings.gradle`,
wrapper or repository declarations, and is compiled only as an autolinked
subproject of the `android/` project that `expo prebuild` generates (gitignored,
rebuilt from scratch by every EAS build). Locking would have to be written by a
full prebuild plus Android build, and the lock would be tied to that generated
project's Expo/React Native version alignment, Gradle plugin and repository
set, so it would go stale or fail the build (`lockAllConfigurations()` rejects
any resolution that differs) on every SDK bump without protecting anything the
Expo-managed build does not already pin.

What bounds resolution today: the module declares exact versions only
(`androidx.core:core:1.17.0`, `junit:junit:4.13.2`), and its transitive
dependencies resolve under the generated app's Expo SDK/React Native versions,
which `apps/mobile/package.json` and `pnpm-lock.yaml` pin. Upgrading the SDK is
the point at which Android dependency versions change; review the Gradle
dependency diff then.

If locking is adopted later, enable it in the `android/` project that prebuild
generates (a config plugin), not in this module's `build.gradle`, and add the
refresh command (`./gradlew dependencies --write-locks`) here.

The examples across all three match the versions currently in the
repository: Expo SDK 57, React Native 0.86, and pnpm 10. Check Expo, Apple,
and Google requirements again when upgrading the SDK.
