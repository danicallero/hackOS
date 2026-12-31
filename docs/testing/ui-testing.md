# UI testing

How the browser, screen and device tests work, how to fill a local database with data to look at, and how
to add screenshots to a pull request. The other suites are in [tests](./README.md).

| Test | Where | With | Proves |
|---|---|---|---|
| Web screen | `apps/web/src/**/*.test.tsx` | Vitest, jsdom | What a screen sends and says. `setupScreen()` (`src/test/screen.tsx`) only replaces the network and the router |
| Mobile screen | `apps/mobile/test/ui/` | Jest | The same, without a device. Use `renderMobile` |
| Browser | `e2e/browser/` | Playwright | Real browser: sizes, keyboard, focus and forms |
| Device | `e2e/mobile/` | Detox | The built app, with real input |

Look for things by role and name. If that is not enough, add an id to
[`ui-test-ids.ts`](../../packages/shared/src/ui-test-ids.ts), for web and mobile at once. Never use CSS
classes. Cover loading, error, disabled and success when they matter.

## Browser tests

```sh
pnpm test:ui:install     # once
pnpm test:ui:browser button-states.spec.ts --project=chromium
```

- Playwright starts Next.js by itself, on a port that depends on the folder, so two worktrees never mix.
  `E2E_WEB_PORT` picks another. `E2E_WEB_URL` uses a web already running and starts nothing.
- The projects are `chromium`, which pull requests require, and `firefox`, `webkit` and
  `mobile-chromium`, which run [at night](./README.md#in-ci).
- The API is invented (`e2e/browser/fixtures.ts`). Never use production accounts or data.
- A test that answers `**/api/**` has to keep `/api/realtime/stream` open and leave
  `/api/me/public-profile` to the fixture (`route.fallback()`). Otherwise the page reconnects all the time,
  or opens the onboarding.
- **Every test starts at the same time**, in December 2026 (`e2e/browser/clock.ts`), so its dates never
  pass. For a time relative to today use `now()`, and for a second browser `newContext()`, both from that
  file. `pnpm check:patterns` rejects the real time. The server of Next.js does keep the real one.
  The web tests of Vitest start then too (`apps/web/test/clock.ts`).
- **Wait for motion with `motionEnds`** (`e2e/browser/fixtures.ts`), never with `animation.finished`: a
  render that cancels the animation rejects it and the test fails now and then.
- **Wait for what you see, never for a time.** Before opening something else, wait until the menu closes and
  returns the focus: it can close what opens next.
- **To measure positions**, wait for the content and for `document.fonts.ready`, and ask for reduced
  motion. Try a narrow Chromium too: on Linux the text and the scroll bars take another width.
- In the nightly WebKit the transition between two account cards never ends: use `skipCardHandover`.
- The nightly WebKit lays an emulated phone out one size late after `setViewportSize`: wait until
  `document.documentElement.clientWidth` is the new width.
- `mobile-chromium` is a touch screen also at 1440 px: controls and rows are 44 px high, and what follows
  the pointer, like the panel of `ListPreview`, is not there.

`project-gallery.spec.ts` needs its own API, because the server of Next.js is who asks:

```sh
API_URL=http://127.0.0.1:3100 E2E_GALLERY_API_PORT=3100 E2E_WEB_PORT=3101 \
  pnpm test:ui:browser project-gallery.spec.ts --project=chromium
```

`accessibility-audit.spec.ts` runs axe over the main pages in both themes and checks narrow screens with
large text. It does not replace trying a screen reader.

When it fails in CI, the summary says which tests failed or only passed on the second attempt, and the
`browser-diagnostics` artifact has the screenshots, and the trace and video of the second attempt: CI does not
record the first one. It also lists the ten slowest specs, and warns when a part takes longer than
`BROWSER_BUDGET_MINUTES`.

## Every screen, checked as drawn

`screen-coherence.spec.ts` opens every page of the web app and each of its views with the answers saved in
`e2e/browser/screens.json`, and fails when a screen says something twice or starts at another height
([the rules](../design/ui-standard.md#coherence)). It finds the pages by itself, so a new one fails with
"has no recorded data", and a page that asks for something new with "requests without a recorded answer".

`/gallery` asks for its data on the server, where these answers do not reach: `project-gallery.spec.ts`
checks it instead.

For one new request, add its answer to `screens.json` by hand. For a new page, record again with the local
app running on [the demo data](#demo-data-for-local-screenshots), and with a campaign that has a piece, a help
request and an account in a project:

```sh
RECORD_EMAIL=you@example.com RECORD_PASSWORD=... pnpm record:screens
```

It only records from `localhost`, and leaves out tokens and addresses. Read the diff before committing it:
it must have invented people only.

## Demo data for local screenshots

On a local database that you can lose:

```sh
pnpm migrate
pnpm --filter @hackos/api seed
pnpm --filter @hackos/api seed:mock
```

It creates people, applications, companies, projects with a team, queues and rooms (#1021), and can be
repeated. `seed:mock -- --only users,enterprises,projects` creates only a part, if what it depends on
already exists. The administrator of `seed` has no password, so create an account and give it access.

## Device tests

Once, on a Mac:

```sh
brew tap wix/brew && brew trust --formula wix/brew/applesimutils
brew install applesimutils
npx detox build-framework-cache   # again after updating Xcode
```

With Metro running (`pnpm --filter @hackos/mobile start`):

```sh
pnpm test:ui:native:build
pnpm test:ui:native:smoke   # only the sign-in
DETOX_CONFIGURATION=android.emu.debug pnpm test:ui:native   # Android
```

- `DETOX_IOS_DEVICE` (`iPhone 17 Pro` by default) and `DETOX_ANDROID_AVD` choose the device.
- The build sets `DEV_CLIENT_DEFAULT_LAUNCHER_URL` (another Metro: `DETOX_METRO_URL`), so the app opens
  directly without the development menu, which no test can close.
- Do not build with `CODE_SIGNING_ALLOWED=NO`: the app could not read its session (`KeyChainException`).

### Critical flows

They accredit someone, register a meal twice and check that a scan refused with a 503 is sent again once,
after restarting the app. They need an API with test data, never the production one:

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

- `E2E_API_UPSTREAM_URL` is the API. `E2E_API_URL` is a proxy that the test itself starts, so leave its port
  free and point `EXPO_PUBLIC_API_URL` at it.
- **Data, clean on every run:** a verified operator with `accredit:scan` and `activity:scan`, in English and
  with the onboarding done; a confirmed person without accreditation (`E2E_PERSON_ID`); another one already
  accredited with `E2E_BADGE_ID`; and a meal and an activity that can be scanned, without scans.
- In the simulator turn off **Settings → General → AutoFill & Passwords → AutoFill Passwords and
  Passkeys**. Its window covers the scanner and Detox does not see it.
- On some simulators Detox does not see the prompt of "Enter code manually". Then the meal and activity
  flows cannot finish, and have to be tried by hand.

## Screenshots on UI PRs

**A pull request that changes how a screen looks has screenshots in a comment**, on the web and in the app.
The tests do not see that an icon is two points off, and hardly anyone will build the app to look at it.

- From the app running, never from a design.
- Every state that changes: open and closed, on and off, and also when the new thing does not appear.
- Without the cookie notice or the onboarding one. **Remove the element of the onboarding notice**, or its
  `data-shell-notice`; if you only hide it with CSS, the header of a narrow page leaves room for it and
  looks broken.
- Without data of real people.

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

# 3. Drive it with Orca's simulator helper, normalized 0..1 coordinates
orca emulator attach <device-udid>
orca emulator tap 0.5 0.296
orca emulator type "you@example.com"
orca emulator gesture '[{"type":"begin","x":0.5,"y":0.78},{"type":"move","x":0.5,"y":0.3},{"type":"end","x":0.5,"y":0.25}]'

# 4. Capture
xcrun simctl io booted screenshot shot.png
```

To unfold an iPhone Duo set the angle, and say which screen to capture:

```sh
orca emulator exec --command "fold 180" --device <device-udid>  # unfold
orca emulator exec --command "fold 130" --device <device-udid>  # book pose
orca emulator exec --command "fold 0" --device <device-udid>    # fold

xcrun simctl io <device-udid> screenshot --display=1 outer.png  # folded
xcrun simctl io <device-udid> screenshot --display=3 inner.png  # unfolded
```

What goes wrong most often:

- **`gesture` uses `type`** (`begin`, `move`, `end`), not `phase`. A `tap` does not scroll a list.
- **The sign-in returns to the form without saying why** if no role of the account has access to the event
  (`event_access`). Being accepted is not enough. The API log says so.
- **Rows added with SQL do not appear** until the screen is reloaded. In the schedule they also need
  `visibility = 'shown'`.
- **Do not use a simulator that somebody is looking at.** Go one step at a time and wait after each reload.
  Closing and opening the app in a loop breaks it (`AppContextLost`): use hot reload and links.
- `fold` can fail and fold anyway a few seconds later. Capture both screens before repeating it: the one not
  in use is black.
- Metro writes `apps/mobile/.expo/types/router.d.ts`, and with it `pnpm typecheck` fails in code that was
  fine. Delete `apps/mobile/.expo/types` first. Never commit `.env`.

If you are going to repeat the same steps, write a Detox test with `device.takeScreenshot()`.

### Posting them

With the GitHub CLI 2.101 or newer:

```sh
gh pr comment <number> --body "What the screenshots show" \
  --attach './desktop.png#Desktop, draft' --attach './mobile.png#Mobile, draft'
```

The text after `#` is the alternative text. Up to 50 files each time. Say in the comment what each one shows.
They never go in the branch or in another one.
