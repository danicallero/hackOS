# Mobile: building and publishing

How a build of `apps/mobile` reaches the App Store, Google Play and the web's APK link: the
production build, the store records and declarations, submission, the checks before and after, and
the oldest build the API still accepts.

Related: [local development and compilation](./dev-setup.md), and
[signing, push and Wallet credentials](./credentials.md), which are set up once per environment.

All `eas` commands run from `apps/mobile`, with `pnpm dlx eas-cli@latest`.

- [Production builds](#production-builds)
- [Submit](#submit)
- [Android APK download](#android-apk-download)
- [Archive with Xcode, without EAS](#archive-with-xcode-without-eas)
- [Minimum supported build](#minimum-supported-build)
- [Release checklist](#release-checklist)
- [Store records](#store-records)
- [Privacy and store declarations](#privacy-and-store-declarations)
- [Artwork and store assets](#artwork-and-store-assets)
- [After release](#after-release)

## Production builds

Build from a committed, clean tree.

```sh
pnpm dlx eas-cli@latest build --platform ios --profile production
pnpm dlx eas-cli@latest build --platform android --profile production
```

| Profile | Result |
| --- | --- |
| `production` | iOS archive, or an AAB for Play |
| `production-android-both` | The AAB and an APK from one Gradle run, one commit and one `versionCode`. EAS delivers both in one `.tar.gz` |
| `production-simulator` | Unsigned release build for the iOS Simulator |

EAS numbers the builds (`appVersionSource: remote`, `autoIncrement`). `expo.version` in `app.json` is
the public version and changes by hand for each store release. The widget extension must carry the
same build number as the app or App Store Connect rejects the archive;
`plugins/withWidgetBundleVersion.js` does it.

An Android build of any `production*` profile stops when it has no `google-services.json`, because
the app would get no push notifications. EAS servers read it from the `GOOGLE_SERVICES_JSON` file
variable ([credentials](./credentials.md#android-fcm-v1)).

### On your own machine

`--local` runs the same steps with your tools. It does not fetch EAS secret or file variables, so
export them. Paths must be absolute, because the builder copies the project to a temporary folder.
Android needs JDK 17; iOS needs macOS, Xcode, CocoaPods and fastlane.

```sh
GOOGLE_SERVICES_JSON="$(pwd)/google-services.json" \
  pnpm dlx eas-cli@latest build --local --platform android --profile production
```

See Expo's [local build limits](https://docs.expo.dev/build-reference/local-builds/).

## Submit

```sh
pnpm dlx eas-cli@latest submit --platform ios --profile production
pnpm dlx eas-cli@latest submit --platform android --profile production
```

For the tarball of `production-android-both`, pass the extracted AAB with `--path`.

Uploading is not publishing:

- **iOS**: the processed build appears in TestFlight. Internal testers get it at once; the first
  build of an external group needs Beta App Review. For the store, attach the build to the version in
  App Store Connect and submit it to App Review. Release is manual (`store.config.json`).
- **Android**: `eas.json` sets no track, so check in Play Console which track received the build and
  promote it by hand.

## Android APK download

The web's "Download APK" link (`APP_STORE_LINKS.apk`) serves `hackos.apk` from the GitHub release
tagged `android-apk`, which is never marked latest. It is for phones without Google Play and is
signed with our own upload key. Never publish the APK that Play Console generates.

1. Build both files. With `--local`, from `apps/mobile`:

   ```sh
   GOOGLE_SERVICES_JSON=<absolute path of google-services.json> \
   EAS_LOCAL_BUILD_ARTIFACTS_DIR=<output folder> pnpm dlx eas-cli@latest build \
     --local --platform android --profile production-android-both
   ```

2. Check that the certificate matches the published APK. If it does not, installed copies cannot
   update.

   ```sh
   apksigner verify --print-certs hackos.apk
   ```

3. Upload it, then update the version and the SHA-256 in the release notes.

   ```sh
   gh release upload android-apk hackos.apk --clobber
   gh release edit android-apk --notes "…"
   ```

Upload before raising `MOBILE_MIN_BUILD_ANDROID`: the API rejects an APK below the floor.

Play signs its copy with another key, so neither can update the other. Moving between them means
uninstalling first.

Never attach `google-services.json`, service-account keys or keystores to a release.

## Archive with Xcode, without EAS

1. Raise `ios.buildNumber` in `app.json`. Nothing increments it here, and App Store Connect rejects a
   number it has already seen for that version.
2. Check that no `EXPO_PUBLIC_API_URL` is set in the shell or in `.env.local`.
3. Generate the project without `APP_VARIANT`, so it keeps the real `com.hackudc.os` identity:

   ```sh
   pnpm exec expo prebuild --clean --platform ios --pnpm
   open ios/*.xcworkspace
   ```

4. Choose **Any iOS Device (arm64)**, check that team `P88YRBYY9T` and the distribution profile are
   selected for the app and the widget extension, then **Product > Archive** and **Distribute App >
   App Store Connect > Upload**.

## Minimum supported build

The API can refuse old installed builds (#999). Each API request and realtime stream carries the
native build number (`X-HackOS-Build`) and the platform (`X-HackOS-Platform`). A build below its floor
gets `426 upgrade_required` and the app shows a blocking update screen that opens the store.

| Variable | Applies to |
| --- | --- |
| `MOBILE_MIN_BUILD_IOS`, `MOBILE_MIN_BUILD_ANDROID` | Builds of that platform. The stores number builds independently |
| `MOBILE_MIN_BUILD` | A platform whose own floor is unset, and builds whose platform is unknown. `0`, the default, means no floor |

Builds older than the headers are recognised by the app's user agent (`hackOS/201 (…; iOS 18.1)`),
by the networking stack (CFNetwork, okhttp) and by Better Auth's `expo-origin` header. Without a
number they count as build 0, so any floor blocks them. The web and tools send none of these and are
not affected.

To raise a floor:

1. Release the new minimum build and wait until the stores have approved it and rolled it out.
2. Set the floor in staging and read `hackos_mobile_client_requests_total{platform,build,outcome}` on
   `/metrics`. `build="unreported"` is an install without the header, and `outcome="rejected"` shows
   who the floor locks out. Only 64 platform and build pairs are labelled; the rest are `other`.
3. Set it in production and restart the API. It applies at once to every installed app, so do it
   before event day, with time for a store review.
4. Only then delete what that build made unnecessary:

   | Kept for old builds | Unused since |
   | --- | --- |
   | `/api/queue/stream`, `/api/logistics/stream` | #892 |
   | `DirectoryEntry.project` (`projects` replaces it) | #935 |
   | Empty `revokedBadgeIds` and `revokedTicketTokens` in the scanner snapshot | |
   | Mobile storage migrations | |

The update button opens the Play listing, or the App Store record `6790912214`. A deployment with its
own app sets `EXPO_PUBLIC_IOS_APP_STORE_ID` when it builds.

## Release checklist

Run the checks:

```sh
pnpm --filter @hackos/mobile typecheck
pnpm --filter @hackos/mobile test
pnpm --filter @hackos/api test
cd apps/mobile
pnpm exec expo export --platform ios
pnpm exec expo export --platform android
```

Then test the candidate on a physical iPhone and a physical Android phone, and on the oldest system
the store listing claims:

- Fresh install, and update over the published build.
- Sign-in, restored session, revoked session, sign-out.
- Push with the app open, in the background and closed, and the screen each tap opens.
- Realtime reconnects after changing between Wi-Fi and mobile data.
- Camera refused and allowed; low light; malformed, unknown and revoked codes.
- NFC read and write. Accreditation waits for the API's answer.
- Scans in airplane mode survive a forced close and are sent in order, once, after a lost response.
- A replaced badge is refused by a second scanner.
- Repeat meal warning with two scanners at the same time; backdated presence.
- Local data after sign-out.
- Wallet: add, update and void a pass on both platforms.
- Spanish, Galician and English; largest text size, VoiceOver, TalkBack, dark mode, reduced motion.
- API errors never look like a confirmation.
- Production API, no development menu, no test accounts.

Keep a record of each candidate: commit, version, build numbers and EAS build ids, API version, who
tested it on which devices, who approved it, and the previous good build.

## Store records

Changing `ios.bundleIdentifier` or `android.package` (`com.hackudc.os`) after release creates a new
app and breaks updates.

### App Store Connect

- The record is `6790912214` (`submit.production.ios.ascAppId`), team `P88YRBYY9T`.
- `store.config.json` holds the categories (`BUSINESS`, `PRODUCTIVITY`) and manual release. Push it
  with `eas metadata:push`, which only works for Apple.
- Export compliance is declared in `app.json` (`usesNonExemptEncryption: false`).
- App Review needs a reviewer account that does not expire, sample ticket and badge codes, how to try
  scanners, notifications and Wallet, and an API with data while the review lasts. Say that people
  apply and create accounts on the website, and that the app is for accepted attendees. The sign-in
  screen names the website without linking to registration; read Apple's account creation and deletion
  rules before changing that.

### Google Play Console

- Play App Signing holds the signing key; we sign with the upload key.
- Category **Events** and the listing are set by hand.
- Play needs the first release of an app uploaded by hand before EAS Submit works.
- Check the [target API level policy](https://developer.android.com/google/play/requirements/target-sdk)
  before each release. Expo's SDK sets the target.

## Privacy and store declarations

The organisation decides the final answers. Review them when data, permissions, SDKs or processors
change.

- The app handles the account, profile, ticket and badge ids, push tokens, notification preferences
  and queue state.
- Staff devices also keep a local copy of attendee names, dietary needs, badges and pending scans. It
  is encrypted ([scanner](./scanner.md#scanner-cache-encryption--isolation)).
- The camera reads codes and takes photos the person chooses. No feature uses the microphone.
- Both stores need the privacy policy URL; Apple also wants the policy inside the app.
- Apple needs App Privacy answers and the age rating. Google needs Data Safety, ads, app access,
  target audience and content rating.
- Removing an account inside the app is required by both stores. The reviewer account must be able to
  reach it ([account](./account.md)).

## Artwork and store assets

| File in `apps/mobile/assets` | Size | Use |
| --- | --- | --- |
| `icon-ios.icon`, `icon-ios-debug.icon` | Icon Composer | iOS icon, and the one of the debug build |
| `images/icon.png` | 1024x1024 | General icon source |
| `images/android-icon-foreground.png`, `android-icon-background.png` | 512x512 | Android adaptive icon |
| `images/android-icon-monochrome.png` | 432x432 | Android themed icon |
| `images/android-icon-notification.png` | 96x96 | Android notifications: white on transparent |
| `images/splash-icon.png` | 1024x1024 | Splash screen |

Keep Android artwork inside the adaptive safe zone, and check the splash in a release or preview
build. Artwork is compiled in: prebuild and compile again after changing it. The brand artwork is not
open-licensed ([BRANDING.md](../../BRANDING.md)).

Store screenshots show the real app with fictional people, in the three languages. Current sizes:
[Apple](https://developer.apple.com/help/app-store-connect/manage-app-information/upload-app-previews-and-screenshots),
[Google](https://support.google.com/googleplay/android-developer/answer/9866151) (which also needs a
512x512 icon and a 1024x500 feature graphic).

## After release

- Watch API errors, push failures, scans that cannot be sent, sign-in failures and crash reports.
- Never roll the API back to a contract an installed build cannot use.
- Revoke lost store or signing credentials at Apple or Google. Removing them from EAS revokes nothing.
