# Mobile: local development and builds

How to run and compile `apps/mobile`: tools, API address, native projects, simulators and devices,
and the EAS profiles for testers. Publishing is in [release.md](./release.md) and credentials in
[credentials.md](./credentials.md).

- [Tools](#tools)
- [Run the stack](#run-the-stack)
- [App identity](#app-identity)
- [Compile and run](#compile-and-run)
- [Native projects are generated](#native-projects-are-generated)
- [Native patches and source builds](#native-patches-and-source-builds)
- [EAS builds for testers](#eas-builds-for-testers)
- [Known problems](#known-problems)

## Tools

- Node 22 or newer, the repository's pnpm 10, and Docker for the local API.
- iOS: macOS, Xcode 26.4 or newer with an iOS Simulator runtime, and CocoaPods. A simulator build
  needs no signing; a device needs a paid Apple Developer membership.
- Android: Android Studio with its bundled JDK, `adb` on the `PATH`, and an emulator with Google Play
  services or a phone with USB debugging.

`pnpm exec expo-doctor`, from `apps/mobile`, checks the setup. EAS can build iOS from another system;
compiling it yourself needs a Mac.

**Expo Go cannot run this app.** It has its own native modules, notifications and NFC, so compile it.
Simulators and emulators cannot read NFC badges.

## Run the stack

From the repository root:

```sh
pnpm install --frozen-lockfile
pnpm infra:up
pnpm migrate
pnpm dev
```

The API listens on port 3000 and the web on 3001. Without configuration the app uses the production
API and `https://os.hackudc.com`. To change it:

```dotenv
# apps/mobile/.env.local
EXPO_PUBLIC_API_URL=http://127.0.0.1:3000
```

| Where the app runs | API address |
| --- | --- |
| iOS Simulator | `http://127.0.0.1:3000` |
| Android emulator | `http://10.0.2.2:3000` |
| Physical device | `http://<IP of the computer>:3000`, on the same network |
| Remote or store build | A public `https` address |

- Any address other than the production one starts the app in development mode, even if the device
  remembers production mode. Without an override the hidden switch goes to `https://api.dani.md`.
- `EXPO_PUBLIC_*` values are readable by anyone who installs the app. Never put a secret in one.
- `EXPO_PUBLIC_EVENT_WEBSITE_URL` changes the event website. It is also the host of the associated
  domains (`webcredentials` and `applinks`) and of the Android company tag links, so it needs a new
  native build and matching association files on that website.

Then, from `apps/mobile`:

```sh
pnpm start                               # Metro
pnpm start -- --clear                    # without its cache
pnpm exec expo start --no-dev --minify   # JavaScript as in production
```

## App identity

| Value | |
| --- | --- |
| Expo owner and slug | `hack-os`, `hackos` |
| iOS bundle id and Android package | `com.hackudc.os` |
| Apple team | `P88YRBYY9T` |
| URL scheme | `hackos`. The API's `MOBILE_APP_SCHEME` must match |

`app.json` holds them. A change of website, team or bundle id also changes
`apps/web/public/.well-known/apple-app-site-association`.

`APP_VARIANT` selects the kind of build in `app.config.ts`:

| `APP_VARIANT` | Effect |
| --- | --- |
| `development` | Name "hackOS (Debug)", ids ending in `.debug` and its own icon, so it installs beside the real app |
| `preview` | APK for 64-bit ARM only, with compressed native libraries. An x86 emulator cannot install it |
| Not set | The real app |

## Compile and run

**Compile debug builds on your machine**, with no EAS build. It is faster and uses no EAS credits.

```sh
cd apps/mobile
APP_VARIANT=development pnpm ios                                      # booted simulator
APP_VARIANT=development pnpm exec expo run:ios --device <udid>        # iPhone
APP_VARIANT=development pnpm android                                  # emulator or phone
```

Fast Refresh covers JavaScript. Compile again after changing a native dependency, a local module in
`modules/`, a config plugin, a permission, an icon or an id.

`expo run:*` reuses existing `ios/` and `android/` folders, with the identity they were generated
with. After changing `APP_VARIANT`, regenerate first:

```sh
APP_VARIANT=development pnpm exec expo prebuild --clean --platform ios --pnpm
```

### iPhone

Use the UDID from `xcrun xctrace list devices`; matching by name fails with apostrophes. If the phone
is locked, the app installs and the launch fails. Open it by hand or run:

```sh
xcrun devicectl device process launch --device <udid> com.hackudc.os.debug
```

### Several simulators

The simulator build can be installed on every booted simulator without compiling again:

```sh
APP="$(find ~/Library/Developer/Xcode/DerivedData/hackOSDebug-*/Build/Products/Debug-iphonesimulator \
  -maxdepth 1 -iname '*.app' | head -1)"
for udid in $(xcrun simctl list devices booted | grep -Eo '[A-F0-9-]{36}'); do
  xcrun simctl install "$udid" "$APP"
  xcrun simctl launch "$udid" com.hackudc.os.debug
done
```

### Check the production bundle

These find errors that only appear in a production bundle:

```sh
pnpm exec expo export --platform ios
pnpm exec expo export --platform android
```

## Native projects are generated

`ios/` and `android/` come from `expo prebuild` and are ignored by git. A manual change there is lost.
Native configuration belongs in `app.json`, `app.config.ts`, a module in `modules/` or a plugin in
`plugins/`. Each plugin says at the top what it fixes.

```sh
pnpm exec expo prebuild --clean --pnpm                  # both platforms
pnpm exec expo prebuild --clean --platform android --pnpm
```

Regenerate after changing a native dependency, a plugin, a native field of `app.json` or the SDK.

Settings that must survive:

| Setting | Why |
| --- | --- |
| `enableSceneSupport` | An app built with Xcode 27 does not open on iOS 27 without it. SDK 58 has it by default |
| `withAndroidGradleMemory.js` | Release builds run out of Metaspace with the template's limits. It sets 4 GiB of heap and 1536 MiB of Metaspace |
| R8 and resource shrinking | On in every Android release build. A crash that only happens in release, after adding a native dependency, usually needs a ProGuard keep rule |
| `disableLibdav1d` for `expo-image` | Saves about 4 MB on iOS. The app cannot show AVIF there; the API only accepts PNG, JPEG and WebP. It needs `ExpoImage` in `buildFromSource` (below) |

## Native patches and source builds

iOS links prebuilt binaries, so a patch to a package's native code can sit in `node_modules` and never
be compiled (#1904).

- React Native itself is always prebuilt. Fix the problem in JavaScript or in a local module. Building
  it from source (`ios.buildReactNativeFromSource`) makes every iOS build much slower.
- Any other package may come prebuilt on one machine and be compiled on another. List every package
  patched on iOS in `expo.autolinking.ios.buildFromSource` in `apps/mobile/package.json`.

`pnpm check:native-patches`, part of `pnpm lint`, fails when a patch breaks either rule.

Patches to drop when their fix ships upstream:

| Patch | Why | Drop it |
| --- | --- | --- |
| `@expo/cli` | On Xcode 26, signing frameworks in parallel can leave some unsigned while the build says it worked | When Expo fixes it, after a clean build and install on a device |
| `react-native-reanimated` 4.5.1 | Reanimated could forget the last frame of an animation, so a raised card went back below the screen while still open (#1948) | With Reanimated 4.9.0 |

### Android dependency locking

`modules/live-updates/android` has no Gradle lockfile on purpose (#1116). It is only compiled inside
the generated `android/` project, so a lock would depend on that project's Expo and React Native
versions and break on each SDK update. The module declares exact versions, and `pnpm-lock.yaml` fixes
the rest. If locking is needed, enable it in the generated project with a config plugin.

## EAS builds for testers

From `apps/mobile`:

```sh
pnpm dlx eas-cli@latest build --platform android --profile preview   # APK
pnpm dlx eas-cli@latest build --platform ios --profile preview       # registered devices
```

The `development` profile exists for an iOS build requested without a Mac; run
`pnpm exec expo start --dev-client` after installing it. Production profiles and local EAS builds are
in [release.md](./release.md#production-builds).

Each profile reads the EAS environment with its name, where `EXPO_PUBLIC_API_URL` and
`GOOGLE_SERVICES_JSON` must exist:

```sh
pnpm dlx eas-cli@latest env:list --environment preview
pnpm dlx eas-cli@latest env:create --name EXPO_PUBLIC_API_URL --value https://api.example.org \
  --environment preview --visibility plaintext
pnpm dlx eas-cli@latest config --platform ios --profile preview      # resolved configuration
```

There are no over-the-air updates: `expo-updates` is not installed, so every change needs a build.

## Known problems

### `expo start` exits without an error

Metro watches the whole monorepo and can pass macOS's limit of open files. The log shows it:

```sh
DEBUG='Metro:*,expo:*' pnpm exec expo start   # Error: EMFILE: too many open files, watch
```

Raise the limit in the shell (`ulimit -n 10240`, also in `~/.zshrc`). If it still fails, close that
terminal: earlier attempts can leave descriptors open.
