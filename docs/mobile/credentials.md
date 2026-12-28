# Mobile: signing, push and Wallet credentials

What the app needs from Apple, Google and Firebase. Each item is set up once per environment and
renewed when it expires or the native capabilities change.

Never commit a `.p8`, a keystore, `credentials.json`, `google-services.json` or a service account
JSON, and never put one in an `EXPO_PUBLIC_*` variable: those are readable in the installed app.

## Signing

EAS holds the signing credentials. Keep an encrypted backup in the organisation's secret store.

```sh
cd apps/mobile
pnpm dlx eas-cli@latest credentials --platform ios
pnpm dlx eas-cli@latest credentials --platform android
```

### Android signing

| Key | Held by | Signs |
| --- | --- | --- |
| App signing key | Google Play App Signing | What Play installs |
| Upload key | EAS, with a backup of the keystore, alias and both passwords | The AAB we upload and our own APK |

### iOS app signing

- An Apple Distribution certificate.
- A provisioning profile for the app and another for the widget extension.
- The UDID of each device that installs a development or ad hoc build.
- These capabilities on the App ID: Push Notifications, NFC Tag Reading, Associated Domains, App
  Groups, Time Sensitive Notifications and Wallet.

Regenerate the profiles after changing a capability. When a certificate or profile expires, published
apps keep working and the next build needs new ones. Removing a credential from EAS does not revoke
it: do that in Apple's Certificates, Identifiers & Profiles.

### Submitting

- iOS: an App Store Connect API key (`.p8`, key id, issuer id) with the smallest role that can upload.
  Apple lets you download it once.
- Android: a Google Cloud service account with the Play Developer API and only the release permissions
  of this app.

## Push notifications

The app registers an Expo push token and the API sends through Expo. Live Activities are the
exception: they need an APNs key on the server (below). The Expo project is
`expo.extra.eas.projectId` in `app.json`; a token registered with another project cannot be used.

The notification icon, its colour and background delivery are in the `expo-notifications` entry of
`app.json`. They are compiled in. The Android channel id is `default` in both
`lib/notifications-setup.ts` and the API.

### Android: FCM v1

1. In the organisation's Firebase project, register the package `com.hackudc.os`.
2. Download `google-services.json`. It is not the Play service account JSON.
   - On your machine, put it in `apps/mobile/`, where it is ignored by git. Without it a debug build
     works and gets no push.
   - For EAS, upload it once per environment, and again when it changes:

     ```sh
     pnpm dlx eas-cli@latest env:set --name GOOGLE_SERVICES_JSON --type file \
       --value ./google-services.json --environment production --visibility sensitive
     ```

   EAS injects it only in build profiles that declare the matching `environment`.
3. Create a service account key with the Firebase Messaging role and upload it with
   `eas credentials`, under Push Notifications.

Do not use another Firebase project as a workaround: the build installs over the real app and stops
receiving push.

### iOS: APNs

Set a Push Notifications key for the team with `eas credentials --platform ios`. APNs keys do not
expire, and Apple limits how many a team can have.

### iOS Live Activities (#966)

Prebuild generates a second target, `ExpoWidgetsTarget`, with id `com.hackudc.os.ExpoWidgetsTarget`
(`com.hackudc.os.debug.ExpoWidgetsTarget` in a debug build).

1. Create the App Group `group.com.hackudc.os` and enable it on the App ID and on both extension ids.
2. Let `eas credentials` or the next build create the extension's profile. Without it the build fails
   when signing.
3. Give the API an APNs token key (`.p8`, key id, team id). Expo's push service cannot send Live
   Activity pushes. Variables: [Live Activities](../features/live-activities.md) and
   [env vars](../operations/env-vars.md).

### Check delivery

On a physical device with a signed build, sign in and allow notifications, then check that the token
reaches `POST /api/me/push-tokens`. An Expo receipt of `ok` means that Apple or Google accepted the
message, not that the phone showed it.

## Wallet passes

Passes are signed by the API with its own Pass Type ID certificate and key (H28). None of the
credentials above apply to them: see [env vars](../operations/env-vars.md) and
[deploy/README.md](../../deploy/README.md).
