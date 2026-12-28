# Mobile sign-in, session and editions

Signing in, restoring a session without a network, signing out, the edition the app shows, and the development
mode. The look of these screens is in
[design/mobile.md](../design/mobile.md#sign-in-and-onboarding).

## Signing in (H4)

- Email and password only. Accounts are created on the web (H10, H12). The screen names the event website as text
  and never links to registration ([release.md](./release.md#app-store-connect)).
- Better Auth's client (`lib/auth-client.ts`) keeps the session in SecureStore, and `lib/api.ts` adds it to every
  request. The `expo()` plugin of the API replaces the origin with `MOBILE_APP_SCHEME://`, which must be one of its
  trusted origins.
- `lib/client-build.ts` sends the build number, the platform and the user agent `hackOS/<build> (<model>;
  <system>)`, which names the phone in the web's list of active devices.
- **The fields are uncontrolled.** Password AutoFill fills them without telling JavaScript, so a controlled value
  would write the empty state over them on the next render. Submitting ends the edit first, which makes iOS report
  the real text, and then reads it.
- The email survives going to password recovery and back. The password never leaves its field.
- An account without `hasEventAccess` is signed out with one native alert. The guard is synchronous, so no event
  screen mounts while the sign-out runs.

## Restoring a session

- `GET /api/me` is the only answer the root needs: session, event access, profile and capabilities. A silent read
  that brings the same data keeps the same object, so nothing renders again.
- **A check of the session never replaces a signed-out form.** The session screen takes the place of the whole
  navigator and would empty every field, so `useMe` reports `loading` or `error` only while it is unknown whether
  someone is signed in. It is known after a sign-out, a 401 or a check without a cookie.
- The background stays plain for 500 ms before the session screen appears.
- **Offline.** If this session has its own stored profile, "Continue offline" appears after a short wait. Without a
  connection at launch the app enters that profile by itself. It never looks for another account's.
- Schedule shows its stored agenda first and then refreshes it. A device that can scan activities also refreshes it
  at launch, each time the app comes to the front, on a silent push and in a background task
  (`lib/schedule-background-task.ts`, at most every 15 minutes). The system decides when that task runs, and never
  for an app closed by force, so it promises nothing.

## Signing out

Signing out is local first: it deletes the session from the device, the scanner's roster and the private files, and
goes to sign-in. The server is told in the background, and a failure is neither shown nor retried (#757). The screen
that recovers a session offers only `Back to sign in`, which does the same.

## Password reset

iOS uses the link `hackos://reset-password`. Android asks for the event website's `/reset-password` page, because
Better Auth then adds the token to the browser's form (`lib/password-reset.ts`).

## Editions

The app shows one edition at a time ([editions](../features/editions.md)).

- The chosen edition is only in memory, and `null` is the current one. A cold start, a sign-in and a sign-out go back
  to it. Requests carry `X-Edition` only for another edition.
- **Scanners always use the current edition.** `scannerFetch` never sends the header, and the API takes the scanner
  capabilities away in a closed edition.
- `switchEdition` clears the stored reads, reads `/api/me` again and mounts the signed-in tree again. A failure goes
  back to the previous edition. The offline profile is only stored for the current one.
- Account shows the selector when there is more than one edition, and a read-only notice while the edition is closed.

## Version and development mode

- The footer of Account and Sign in shows the version and the commit of the build (`app.config.ts`).
- A build older than the API accepts gets `426` and the root shows `UpgradeRequiredScreen`
  ([minimum build](./release.md#minimum-supported-build)).
- Seven taps on that footer offer a change between production (`api.hackudc.com`) and development
  (`api.dani.md`). Changing deletes the session, the stored data, the passes, the roster and **every scan still
  waiting to be sent**. A red `DEV` badge covers every screen while development is on.
