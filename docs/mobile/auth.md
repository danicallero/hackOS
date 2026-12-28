# Mobile auth, session and editions

## Auth flow (H4)

- `lib/auth-client.ts` — Better Auth client using `expo-secure-store` for
session storage instead of a cookie jar (H4's explicit requirement).
- `lib/client-build.ts` — headers on every request: the build number (#999)
and a `hackOS/<build> (<model>; <system>)` user-agent. Better Auth stores it
on the session at sign-in, so the web's Active devices list names the phone;
a session opened by an older build keeps the generic "hackOS app" label
until it signs in again.
- `lib/api.ts` — thin wrapper around the auth client's underlying fetch so
every API call (not just `/api/auth/*`) carries the restored session.

`app/(auth)/sign-in.tsx` — email/password only; no in-app registration. The
anonymous event feed supplies the configured event name, while the task
heading remains the localized "Sign in" label for visual and screen-reader
orientation. Missing credentials are reported inline and focus moves to the
first field that needs attention instead of hiding validation behind a disabled
submit button. The email and password rows use compact placeholder labels beside their icons. The password field has a 52-point, screen-reader-labeled reveal
action, and password recovery keeps a 44-point hit target. At standard text
sizes, the screen is fixed (no scrolling) and the form is anchored to the top,
so showing or hiding the keyboard (including the Passwords/Face ID sheet) never
moves it; the account/application note sits behind the keyboard. The note shows
the configured `EXPO_PUBLIC_EVENT_WEBSITE_URL` as selectable text but
deliberately does not link out to account creation (see
`docs/mobile-release.md`). The email and password fields are uncontrolled
native inputs (no `value`) with the username/current-password pairing:
Password AutoFill fills them without a JS event, so a controlled value would
let a re-render (a focus change, a tap outside) write the empty JS state over
the filled field. Submit ends editing first, which makes iOS report each
field's real text, then reads it. No focus is forced back after the provider
sheet closes. The email draft outlives the screen, so it is still there after
the password-reset step; the password never leaves the field.

**A session check never replaces a signed-out form.** The root layout swaps the
whole navigator for the session screen when there is no profile and `useMe`
reports `loading` or `error`, which empties every native field under it. So
`useMe` reports them only while it is unknown whether someone is signed in. It
is known after a sign-out, a 401, or a check without a session cookie; from then
on the foreground check stays silent, even if it is slow or fails. A 401 leaves
its cookie in SecureStore, and that cookie no longer counts as a session. When a
check of a possible session fails it is still unknown, so the next check shows
the session screen, not a sign-in form it might take away.
`test/ui/signed-out-forms-stay-mounted.test.tsx` covers it for every `(auth)`
screen.

iOS additionally associates the domain through
`webcredentials`. The mobile root uses one authoritative, repeatable-read
`GET /api/me` snapshot for session validity, role-derived event access,
profile and navigation facts. A background revalidation retains the existing
snapshot reference when its JSON data is unchanged, avoiding context-wide
screen updates while still publishing changed labels, profile data, and
capabilities. Input-heavy authentication screens consume the separately
stable session-action context instead, so profile changes never re-render
their native credential fields;
Better Auth remains the cookie/sign-in/sign-out transport and does not run a
second session probe on startup.

If authentication succeeds but the account lacks role-derived `hasEventAccess`, the app
revokes that device session and returns to sign-in with a native, modal
access-denied alert. The route signal is consumed before presentation so
VoiceOver does not hear the same denial again after a remount. `hasEventAccess`
is also part of the synchronous protected-stack guard: an ineligible account
never mounts an event screen while its asynchronous sign-out is running. If that check takes
longer than 500 ms, the same session progress state shows instead of an empty page.
(accounts come from the web onboarding/invite flows, H10/H12).

## Session restore and offline launch

`app/_layout.tsx` keeps a neutral background while the authenticated profile
restores. It only announces and renders the session progress state
(`components/session-state.tsx`, Emilia with a key) after a 500 ms grace period, so a normal
fast restore does not flash an intermediate screen. When the current Better
Auth session has its own cached `/api/me` profile, a "Continue offline"
action appears after a further short grace period and restores only that
session-bound profile; it never searches or restores another account's
cache. When the device reports no connectivity at launch, `useMe` enters
that offline profile on its own, so the app opens straight onto the cached
Schedule without waiting for the request to time out.

Schedule renders its stored agenda first and revalidates in place; devices with the activity-scan capability also refresh that stored agenda at launch and on every foreground, so the offline scanner stays reachable from the latest schedule. On iOS the silent queue/schedule-reminder wake (`content-available`, no new entitlement or native module) also refreshes it in the background. Those devices also register a periodic `expo-background-task` (`lib/schedule-background-task.ts`: BGTaskScheduler on iOS, WorkManager on Android, 15 min minimum interval), unregistered on sign-out or loss of the capability. The OS decides when it runs, iOS often much later than asked and never for a force-quit app, so it is a top-up with no freshness guarantee. iOS skips it on simulators. The module is native, so the change ships only with a new build. Without a stored agenda, Schedule shows timeline skeleton rows instead of a spinner. A persistent recovery error still shows retry and one local
`Back to sign in` action.

## Sign-out

Sign-out is local-first (`lib/auth-client.ts`):
the shared `signOut()` helper clears the SecureStore session (including
chunked variants) and the in-memory session atom before notifying the
`/api/me` store, so a device with no reachable server is signed out
immediately and lands on sign-in. Every sign-out path also clears the offline
roster and privately downloaded files. Server-side session revocation then runs
as a best-effort, fire-and-forget `POST /api/auth/sign-out` with the
pre-captured cookie; a failed revoke never blocks, retries, or surfaces an
error (#757). Recovery, account, and pending-removal surfaces expose `Back
to sign in`; that action clears the local session synchronously and replaces
the route without waiting for SecureStore or the server. The session-recovery
surface deliberately has no second sign-out control: it would perform the
same local escape and make environment-switch recovery ambiguous.

## Password reset

`app/(auth)/forgot-password.tsx` and `reset-password.tsx` share the same
leading, task-first composition. Their primary actions remain discoverable,
invalid values are explained beside the relevant field, and focus moves to
the first correction. They use the same fixed composition at every text size,
preserving field focus and entered values while the keyboard opens or closes.
The request uses
`lib/password-reset.ts` to keep the platform boundary explicit: iOS keeps
the `hackos://reset-password` native callback, while Android requests the
event website's `/reset-password` callback so Better Auth appends the token
to the browser form instead of opening the native route or returning raw API
output.

## Editions

One installation hosts one edition per year ([`multi-edition-plan.md`](../multi-edition-plan.md)). The app views one edition at a time; the contract lives in `@hackos/shared/editions`.

- **Viewed edition** (`lib/edition.ts`): in-memory only, `null` means the current edition. It resets on every cold start, on sign-in (`signIn.email`) and on sign-out, never persisted. `apiFetch`, the realtime stream, photo and file downloads send `X-Edition` only while a non-current edition is selected.
- **Scanners are always current.** `scannerFetch` (live scans, offline replay, snapshot sync) passes `currentEdition: true`, so `apiFetch` never adds the header: a closed edition cannot be scanned. Closed editions also drop the scanner capabilities server-side, so those tabs disappear by capability.
- **Switching** (`switchEdition` in `lib/me-context.tsx`): checks `GET /api/me/editions` against the new edition, clears the user's cached reads, refetches `/api/me` (tabs and capabilities follow) and bumps an epoch that remounts the authenticated tree. A failure restores the previous edition. The offline profile is only cached while viewing the current edition.
- **Selector**: a labeled `Edition` row in Account's Profile section using the same native menu as Language; shown only when `shouldShowEditionSelector` (more than one edition).
- **Read-only notice**: `EditionClosedNotice` at the top of Account while `me.edition.status` is `closed`. `edition_closed` errors map to `editionClosedError` in `apiErrorCopy`.
- **Project detail** shows an `Edition` row when the project payload carries `edition` and more than one edition exists. The app has no certificates screen yet, so nothing to group there.

## Build identification, minimum build and developer mode

The installed-version footer in Account and Sign in reads
`v<version> · <commit>`: `app.config.ts` embeds the short commit the binary was built
from (`EAS_BUILD_GIT_COMMIT_HASH`, `GITHUB_SHA`, or the local checkout).

- `lib/client-build.ts` sends the native build number as `X-HackOS-Build` on API
and realtime requests. When the API answers `426 upgrade_required`
(`lib/upgrade-required.ts`), the root layout replaces the app with
`UpgradeRequiredScreen`, which opens the store (#999). See
[mobile-release](../mobile-release.md#minimum-supported-build).
- `lib/app-version.ts` shows the installed binary's version and a seven-character
commit in Sign in and Account. `app.config.ts` captures EAS/CI commit metadata,
falling back to the checkout's HEAD when building locally; builds without Git
metadata retain the version alone.

Seven taps on the understated installed-version footer in Account
or Sign in reveals a confirmation that switches between production
(`api.hackudc.com`) and development (`api.dani.md`). The choice is persisted
in SecureStore. A switch clears the local session and all endpoint-specific
caches, downloaded passes, roster data, and every pending scanner queue before
enabling the new API. Revoking the old server session is best effort and never
blocks a switch while offline. Android's bare SQLite default-directory path is converted to a `file://` URI before FileSystem reads it, so the switch also works on a fresh install. Cleanup runs from Sign in too.
A fixed
red `DEV` badge overlays every screen while development is active. This is
intentionally undiscoverable during ordinary use.
