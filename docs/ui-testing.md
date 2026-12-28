# UI testing

hackOS has one UI test contract across its web and native clients. The browser
suite uses Playwright for real browser sessions; the mobile suite uses React
Native Testing Library for fast screen interaction tests and Detox for optional
simulator/device acceptance runs.

## Test layers

| Layer | Location | Runner | What it proves |
| --- | --- | --- | --- |
| Web browser | `e2e/browser/` | Playwright | Browser behavior, responsive mobile-browser layout, keyboard and form interaction |
| Web screen | `apps/web/src/**/*.test.tsx` | Vitest + jsdom | What a screen sends and says. `setupScreen()` in `src/test/screen.tsx` mounts it in the real providers with only the network and the router faked |
| Native screen | `apps/mobile/test/ui/` | Jest + React Native Testing Library | Native component semantics and interaction without a device |
| Native device | `e2e/mobile/` | Detox | The built Expo development app responds to real simulator/emulator input |

The shared selector source is
[`packages/shared/src/ui-test-ids.ts`](../packages/shared/src/ui-test-ids.ts).
Use an accessible role/name first; add a selector there only when a flow needs
a stable cross-locale contract. Do not select by CSS classes, layout text, or
component implementation details.

## Contents

- [Test layers](#test-layers)
- [Browser tests](#browser-tests)
- [Demo data for local screenshots](#demo-data-for-local-screenshots)
- [Native mobile tests](#native-mobile-tests)
- [Adding a flow](#adding-a-flow)
- [Screenshots on UI PRs](#screenshots-on-ui-prs)
  - [Native: build, drive, capture](#native-build-drive-capture)
  - [Posting them](#posting-them)

## Browser tests

Install the Playwright browsers once:

```sh
pnpm test:ui:install
```

Run the suite from the repository root:

```sh
pnpm test:ui:browser
```

The config starts a disposable Next.js server, then runs the same specs in
Chromium, Firefox, WebKit, and a Pixel 7 browser profile. CI uses port `3101`;
locally the port (4100-6099) is derived from the checkout path, so each
worktree reuses only its own dev server and never attaches to another
worktree's code. Set `E2E_WEB_PORT` to pick the port yourself; whatever listens
there is reused. To test an already-running or remote
deployment, set `E2E_WEB_URL`; Playwright will then skip starting Next.js:

```sh
E2E_WEB_URL=https://web.example.test pnpm test:ui:browser
```

The gallery spec serves its own HTTP fixture because browser routes cannot
intercept server-rendered requests. Each CI shard points Next.js at the fixture
on port 3100. To run it locally with a fresh Next.js server, choose free ports
and run one browser project at a time (all projects share the fixture port).

```sh
API_URL=http://127.0.0.1:3100 E2E_GALLERY_API_PORT=3100 E2E_WEB_PORT=3101 \
  pnpm test:ui:browser project-gallery.spec.ts --project=chromium
```

The current smoke flow deliberately exercises client-side validation, so it
does not require a seeded account or a live API. Authenticated flows should
use a dedicated test account and API fixture rather than production data.
The shared browser fixture models completed networking onboarding. Catch-all
`**/api/**` mocks must serve `/api/realtime/stream` as a persistent event stream and delegate
`/api/me/public-profile` with `route.fallback()`. Otherwise, reconnecting SSE
requests or an empty profile response can disturb the scenario or open the
onboarding screen. Onboarding scenarios explicitly override the profile route
to exercise incomplete, hidden, shared and deferred states.

The judging save and alignment specs share `e2e/browser/judging-helpers.ts`: it
installs the room/project API fixtures and review saves, and
returns per-test review state and failure controls. Presentation timing, deck
visibility and challenge memberships remain scenario-specific (#1135).

CI logs report each test's start, result and duration, completed/remaining counts,
and a heartbeat every 30 seconds listing active tests and their elapsed time.
The final log ranks the ten slowest tests. The `browser-diagnostics` artifact
contains JSON timings, failure screenshots, and the trace and video of the retry.
CI records only that retry: recording every test took a quarter of the suite's
time. A local run has no retry, so it records every test and keeps the failures.
Runner CPU and memory are printed
before server startup. Other jobs' progress remains visible in the Actions job list.

The Chromium project is the required pull-request smoke subset. CI splits it
across five shard jobs, each with its own runner and its own production Next.js
server (`next build` + `next start`, started in the background while Chromium
installs; Playwright attaches through `E2E_WEB_URL`), with two workers per shard.
Those builds, and the nightly's, set `SKIP_BUILD_TYPECHECK=1`: the `typecheck` job
generates the route types and checks the same code once. Image builds never set it.
The dev server it replaced compiled every route on first request. Every shard uploads separate diagnostics, including the build and
server logs; the aggregate `browser critical-flow smoke` check passes only when all
shards pass. The config's worker default remains overridable with `E2E_WORKERS`.
Each shard restores `~/.cache/ms-playwright` (keyed on the Playwright version)
and `apps/web/.next/cache` so the browser download and incremental compilation are
skipped when unchanged.
The subset includes
the judging-room transition scenario, whose API read model and SSE connection
are deterministic in-process fixtures. Firefox, WebKit, and mobile Chromium
run nightly (and on manual dispatch) in the informational `Browser cross-engine
(nightly)` workflow, sharded three ways per project; it has no pull-request
trigger and is not a required check. Browser jobs use the Ubuntu 24.04 runner
image rather than the moving `ubuntu-latest` label. The nightly shards run inside
the official Playwright container matching the version in `pnpm-lock.yaml`, so no
browser or system library is installed during the run (#1546). WebKit runs
headed under `xvfb-run`: its headless Linux build crashes the page while a dialog
animates in.
That build also never finishes the view transition between two account cards, so
specs that move between them call `skipCardHandover` (`e2e/browser/card-handover.ts`),
which changes nothing in the other engines. Each click takes about a second there,
so the WebKit project has a 60 s limit per test.
Like the Chromium PR subset it serves
the production build (`next build` + `next start`, via `E2E_WEB_URL`); on the
dev server WebKit sometimes took over five seconds to commit a client-side
navigation after the route's RSC payload and chunks had already loaded, failing
the shell route-focus scenario in 2-4 of 8 cold runs (0 of 8 on the production
build; #1472). Each shard job and the closing summary job
list failed and flaky tests in the run summary. The Chromium shards list their
flaky tests (those that passed only on retry) the same way, with their ten slowest
specs, and warn when a shard takes longer than `BROWSER_BUDGET_MINUTES`. Scenarios
wait for observable UI state rather than fixed delays. Invitation-language scenarios seed the language and the
cookie-notice dismissal preference before hydration; they test onboarding
language synchronization without racing the unrelated cookie overlay.
Filter scenarios wait for dismissed menus to unmount and restore trigger focus
before opening a non-modal response review; delayed menu focus restoration can
otherwise dismiss the newly opened review.

`accessibility-audit.spec.ts` runs axe on representative public, authentication
and staff states in both themes, attaches violations and manual-review items,
and checks narrow layouts with enlarged text. It checks actual control bounds
as well as document width: clipping overflow must not hide a failed layout.
Run it with `pnpm test:ui:browser accessibility-audit.spec.ts --project=chromium`.
The separate navigation, shared-control, schedule and statistics scenarios
exercise keyboard behavior and focus restoration. Automated scans do not
replace assistive-technology sessions or verification of uploaded documents,
video captions and arbitrary event content.

## Demo data for local screenshots

Against a disposable local database, run migrations, the bootstrap seed, then
mock data (#1021):

```sh
pnpm migrate
pnpm --filter @hackos/api seed
pnpm --filter @hackos/api seed:mock
```

The mock seed reuses the form granting the Participant role, or creates a
fallback form with an immutable version. It creates example.com users,
application responses, submitted native projects with active team members and
challenge selections, tickets, and an enterprise-owned room for each demo queue.
Re-running preserves these fixtures. To seed selected modules, pass
`-- --only users,enterprises,projects`; dependencies must already exist.
The bootstrap user has no password credentials: use the normal authentication
setup before opening the queue and judging pages.

The API integration suite runs `seed` and `seed:mock` against a fresh migrated
schema in the isolated test database, repeats the mock seed, and checks roster, form-version, eligibility
and room ownership consistency. Run it alone with
`pnpm --filter @hackos/api test:serial test/seed-mock.test.ts`.

## Native mobile tests

Mobile discovery includes both `.test.ts` and `.test.tsx` under `lib/` and
`test/`, including the native header contract tests. CI runs the complete Jest
suite with two workers; the default local command stays serial.

Fast native UI tests run with the existing mobile Jest command and are included
in the root `pnpm test:ui` command:

```sh
pnpm --filter @hackos/mobile test:ui
```

Device-level tests use Detox. One-time host setup for iOS:

```sh
brew tap wix/brew && brew trust --formula wix/brew/applesimutils
brew install applesimutils
npx detox build-framework-cache   # re-run after an Xcode upgrade
```

Then, with Metro running (`pnpm --filter @hackos/mobile start`) and the API
reachable for anything past the sign-in screen:

```sh
pnpm test:ui:native:build
pnpm test:ui:native

# Android emulator example
DETOX_CONFIGURATION=android.emu.debug pnpm test:ui:native
```

The iOS build is an expo-dev-client, which by default stops at the dev
launcher's server list and floats a dev-menu button over the app — neither of
which a spec can tap past. The Detox build targets the host simulator
architecture rather than compiling both arm64 and x86_64. The Detox build therefore sets
`DEV_CLIENT_DEFAULT_LAUNCHER_URL` (default `http://localhost:8081`, override
with `DETOX_METRO_URL`), which `app.config.ts` turns into Info.plist keys that
boot straight into Metro and suppress the dev menu. Those keys are only
emitted when that variable is set, so ordinary `expo run:ios` builds keep the
launcher. The build also does **not** pass `CODE_SIGNING_ALLOWED=NO`: without
entitlements `expo-secure-store` throws
`KeyChainException: A required entitlement isn't present` the moment the app
reads its stored session.

Generated `apps/mobile/ios` and `apps/mobile/android` directories stay ignored
by CNG. Override the default simulator/device with `DETOX_IOS_DEVICE` or
`DETOX_ANDROID_AVD`; the default iOS device is `iPhone 17 Pro`. Native-device
acceptance remains separate from the default UI command because it needs
host-specific hardware and can take much longer than the component suite.

CI runs the hardware-free browser smoke and mobile component suite. Before a
pilot, run the complete critical-flow gate against a disposable seeded
environment:

```sh
export E2E_API_URL=http://127.0.0.1:3005
export E2E_API_UPSTREAM_URL=http://127.0.0.1:3000
export E2E_OPERATOR_EMAIL=operator@example.test
export E2E_OPERATOR_PASSWORD='fixture password'
export E2E_PERSON_ID=101
export E2E_BADGE_ID=E2E-BADGE-101
export E2E_NEW_BADGE_ID=E2E-BADGE-NEW
export E2E_MEAL_ACTIVITY_ID=201
export E2E_RECORDABLE_ACTIVITY_ID=202
pnpm test:ui:native:build
pnpm test:ui:critical
```

For the dedicated iOS test simulator, turn off **Settings → General → AutoFill
& Passwords → AutoFill Passwords and Passkeys** before running the gate
([Apple instructions](https://support.apple.com/guide/iphone/automatically-fill-in-strong-passwords-iphf9219d8c9/ios)).
The password-save sheet is hosted outside the app; it can intercept scanner
input while remaining absent from Detox’s app hierarchy. The fixture login
uses native typing because direct replacement does not exercise the credential
field’s change events.

Start the fixture API at `E2E_API_UPSTREAM_URL` and point Metro’s
`EXPO_PUBLIC_API_URL` at `E2E_API_URL`. Leave that proxy port free: the critical
flow suite owns it and forwards to the real fixture API. For a headless
simulator, append `--headless` to the native test command.

Seed exactly one verified operator with `accredit:scan` and `activity:scan`,
English UI language, completed notification/profile onboarding and confirmed
dietary/meal preferences;
one confirmed, unaccredited person (`E2E_PERSON_ID`); one
separate already-accredited person with `E2E_BADGE_ID`; and two currently
scannable activities, one meal and one non-meal recordable activity. Reset the
four domain rows before every run so accreditation starts unassigned and both
activity counts start at zero. These reserved values are the complete fixture
contract; never point the suite at production. Run only the native auth smoke
with `pnpm test:ui:native:smoke`.

The meal scenario performs the same badge twice and waits for the explicit
repeat-confirmation state. The recordable-activity scenario rejects its write
through the test proxy with a retryable 503 and verifies that the upstream has not acknowledged it. It
restarts the process, restores forwarding, and verifies that the encrypted
SQLite queue replays the same idempotency key with exactly one acknowledgment:
scanning the badge again must reach repeat confirmation. SSE connections are
excluded only from Detox idle synchronization; the blacklist does not simulate a network outage. Scanner writes reuse the durable local scan ID
as their idempotency key, so this covers transient failure, recovery, and the
no-duplicate boundary on a device.

## Geometry assertions

Wait for the relevant content and `document.fonts.ready` before measuring.
Geometry-only scenarios should request reduced motion so opening scale animations
do not change bounding boxes while assertions read them. Check the allocated
layout tracks and available control space rather than a fixed search-width
percentage that changes whenever a permitted toolbar action is added. Include
narrow Chromium coverage: Linux scrollbar and font metrics can expose wrapping
that a macOS screenshot misses.

## Adding a flow

1. Put browser scenarios in `e2e/browser` and compose them from the fixture or
   a page object.
2. Put fast native scenarios in `apps/mobile/test/ui` and render through
   `renderMobile`.
3. If both clients need a new stable hook, add it to `UI_TEST_IDS` and wire it
   into the web `data-testid` and native `testID` surfaces together.
4. Exercise loading, error, disabled, and success states that matter to the
   story. Keep credentials and event data outside the repository.

The initial contract covers sign-in/session continuity (H4) and the shared
mobile experience (H55); it is intentionally small so future domain flows can
be added without creating a second selector vocabulary.

## Screenshots on UI PRs

**A PR that changes what a screen looks like ships screenshots in a PR
comment.** Component tests prove behavior, not appearance: a card can pass
every assertion and still have an icon two points off the title's center line.
Most reviewers are not going to compile a dev client to see a spacing change, so
a PR without pictures gets reviewed on the diff alone — which is exactly how
alignment and truncation bugs survive review.

This applies to `apps/mobile` and `apps/web` alike, and to agents as much as
humans. Show the states that changed: for a collapse/expand affordance that is
collapsed **and** expanded; for a toggle, both positions; for anything
conditional, the case where the new UI is absent. Screenshots of a running app
are the point — mockups and cropped design files are not a substitute.

On the web, take the onboarding notice out of the picture by removing its
element, or its `data-shell-notice` attribute along with it. Hiding it only with
CSS makes a narrow page look broken: `PageHeader` still finds the notice, gives
up the room beside the sidebar control, and the control covers the title.

### Native: build, drive, capture

```sh
# 1. Point the build at a local API. Check the port is free first: other
#    worktrees on the same machine may already hold :3000/:3001.
lsof -nP -iTCP:3000 -sTCP:LISTEN
printf 'EXPO_PUBLIC_API_URL=http://127.0.0.1:3005\n' > apps/mobile/.env
cd apps/api && PORT=3005 BETTER_AUTH_URL=http://127.0.0.1:3005 WORKERS_INLINE=true pnpm dev

# 2. Build and launch the dev client. The first run is the slow one: it installs
#    the pods and compiles the native modules (React Native itself is prebuilt)
cd apps/mobile && APP_VARIANT=development pnpm exec expo run:ios --device "iPhone 17 Pro"

# 3. Drive it — Orca's simulator helper, normalized 0..1 coordinates
orca emulator attach <device-udid>
orca emulator tap 0.5 0.296
orca emulator type "you@example.com"
orca emulator gesture '[{"type":"begin","x":0.5,"y":0.78},{"type":"move","x":0.5,"y":0.3},{"type":"end","x":0.5,"y":0.25}]'

# 4. Capture
xcrun simctl io booted screenshot shot.png
```

On an iPhone Duo, set the hinge angle (0 to 180) after attaching, and name the
display to capture, because `simctl` refuses to choose between the two:

```sh
orca emulator exec --command "fold 180" --device <device-udid>  # unfold
orca emulator exec --command "fold 130" --device <device-udid>  # book pose
orca emulator exec --command "fold 0" --device <device-udid>    # fold

xcrun simctl io <device-udid> screenshot --display=1 outer.png  # folded
xcrun simctl io <device-udid> screenshot --display=3 inner.png  # unfolded
```

Gotchas that cost real time:

- **Gesture points use `type`, not `phase`** — `begin` / `move` / `end`. A
  single `tap` cannot scroll a `SectionList`; use `gesture`.
- **Seeded rows won't appear** until the page is refreshed: reads are direct
  from Postgres, and live pages refresh through their domain-scoped SSE topic.
  Schedule rows still need `visibility = 'shown'`, not `'public'`.
- **Sign-in needs role-derived `hasEventAccess`**
  (`apps/api/src/modules/access/role.ts`): a fresh account bounces
  straight back to the form unless it holds an assigned, non-deleted role with
  `event_access = true`. `hasEventAccess` is the canonical API field; an
  accepted application or capability alone no longer grants it.
  The bounce is silent, so check the API log rather than guessing.
- **Don't drive a simulator the user is looking at.** Run screenshot sweeps in
  the foreground, one step at a time, with a settle wait after each reload;
  never leave a terminate/relaunch loop running in the background (the
  relaunch race crashes the dev client with `AppContextLost`). Prefer Metro
  hot reload and deep links over terminate/launch.
- **`fold` can report a failure and still fold.** On a very busy Mac it exits 1
  with "guest helper (serve-sim-duo-hid) failed to start or reply", and the pose
  can change a few seconds later. Capture both displays before retrying: the one
  not in use comes out black.
- **Running Metro writes `apps/mobile/.expo/types/router.d.ts`**, which narrows
  `router.push()` and makes `pnpm typecheck` fail on pre-existing call sites.
  `rm -rf apps/mobile/.expo/types` before typechecking. Never commit `.env`.

Detox (`e2e/mobile`) is the alternative when a flow is worth keeping as a
spec — `device.takeScreenshot()` writes to the artifacts directory. Prefer it
when you would otherwise repeat the same manual drive on every revision.

### Posting them

Attach the files straight to the PR comment with the GitHub CLI (2.101+):

```sh
gh pr comment <number> --body "What the screenshots show" \
  --attach './desktop.png#Desktop, draft' --attach './mobile.png#Mobile, draft'
```

Alt text follows `#`; up to 50 files per call. Write the comment so its text
still says what each screenshot showed. Screenshots never belong on the code
branch, and no throwaway `assets/<slug>` branch is needed.
