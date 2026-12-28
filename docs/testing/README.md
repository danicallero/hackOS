# Tests

What each suite proves, how to run it and what CI does. Browser and device tests, and the screenshots of a
pull request, are in [UI testing](./ui-testing.md).

A test checks what [the user stories](../product/user-stories.md) and
[the invariants](../product/rules.md) promise: the answer, what stays in the database and what happens on
failure. A story number in a test name proves nothing.

## Suites

| Suite | Command | Uses |
|---|---|---|
| API | `pnpm --filter @hackos/api test` | Real Postgres, Valkey, S3 and Mailpit |
| Web | `pnpm --filter @hackos/web test` | Vitest: Node for calculations, jsdom for screens |
| Mobile | `pnpm --filter @hackos/mobile test` | Jest, without a device |
| Shared | `pnpm --filter @hackos/shared test` | |
| Campaign render | `pnpm --filter @hackos/render test` | Templates, command line and render worker with a fake engine, without Chrome or FFmpeg |
| Browser | `pnpm test:ui:browser` | Playwright, with an invented API |
| Device | `pnpm test:ui:native:build`, `pnpm test:ui:native` | Detox, with a simulator |
| Repository checks | `node --test scripts/*.test.mjs` | |
| Deployment | `bash deploy/test-*.sh` | Bash and, for some, Docker |
| Memory collector | `go test deploy/metrics/main.go deploy/metrics/main_test.go` | Go |
| The same in containers | `bash deploy/metrics/test-runtime.sh` | Docker |
| Android Live Updates | `cd apps/mobile/android && ./gradlew testDebugUnitTest` | The generated Android project |

**What they do not prove.** Browser tests do not know whether the real API answers like that. No suite
proves the camera, NFC, push delivery or how a notification looks: that is tested by hand before a release.

## API

They need `pnpm infra:up`. While working, run one file:

```sh
pnpm --filter @hackos/api test:serial test/queue/rooms.test.ts
```

- `test/helpers.ts` has what they start from: `useTestApp()`, `createUserWithCapabilities()`, `asUser()`.
  `asUser` sends `x-test-user-id`, which only works with `NODE_ENV=test`.
- Import the application inside the test, or after `test/setup.ts`, which prepares its variables.
- A route that writes needs the normal case, the business error and, if the story asks for it, two requests
  at once or repeated.
- Do not replace the clock of Valkey: a test of an expiry waits for the real one.
- Do not leave reads running when an answer fails early. They can block the cleaning before the next test.

**The whole suite** goes in eight parts with the files shared out by length, so a new file needs nothing.
Each part has its own database (`hackos_test_shard_N`), bucket and Valkey database. `API_TEST_JOB=1` to `4`
runs only two of them, as CI does.

**Two runs at once**, from two worktrees, step on each other. Give each one its own services:

| Variable | Notes |
|---|---|
| `TEST_DATABASE_URL` | |
| `TEST_VALKEY_URL` and `VALKEY_URL` | The complete suite uses eight databases from this one, within 0 to 15 |
| `S3_*` | `S3_BUCKET` is the start of the name |
| `SMTP_HOST`, `SMTP_PORT`, `TEST_MAILPIT_URL` | **The email tests empty that inbox** |

Do not set `WEB_URL` or other variables of your development server: some tests expect the defaults.

## Web

In jsdom, `test/setup.ts` wraps the events of Testing Library in `act`. What finishes later, such as timers
or promises that the test resolves, goes in `act` too. Warnings are never silenced.

## In CI

| Event | Runs |
|---|---|
| Draft pull request | `lint` and `typecheck` |
| Ready pull request | Also the suites its changes can affect. A newer commit cancels the run |
| Push to `staging` or `main` | Every suite, whatever changed. Nothing in progress is cancelled |

The run after a merge covers what the pull request skipped, and what two pull requests break together. In a
burst of merges only the newest one waits, and it tests all of them.

| Job | Runs |
|---|---|
| API | Four jobs with two parts each. The first one also applies the migrations over the target branch (after a merge into `staging`, over `main`; into `main`, over the previous commit) |
| Web | Unit tests in two jobs |
| Mobile | Unit tests with four workers. It reuses the modules compiled by the last run on `staging` |
| Browser | Chromium in five parts, over a production build |
| Images | In a pull request, only if the change can break that Docker build. After a merge, `Build images` does it |
| Memory collector | Only if `deploy/metrics/` or CI itself changes |
| `ci` | Passes when every other job passed or was skipped for a reason that `scripts/ci-gate.mjs` knows |

Firefox, WebKit and mobile Chromium run every night and do not block anything.

**What a change runs** is decided by the table in `scripts/ci-changes.mjs`. The first rule that matches wins,
and a path without a rule runs everything. A rule follows what a suite reads, not only its folder: the API
tests read `deploy/`, for example. `pnpm check:ci`, part of `pnpm lint`, fails when a suite names a file of
another workspace and the rule of that file leaves the suite out: add the suite to the rule.

**Required checks.** GitHub counts a skipped check as passed, so `ci` is what notices one that should have
run. In a draft it is called `ci (draft)`. The rulesets still require the six older names, and three jobs exist
only to report them: remove them when both rulesets require `ci` alone.

**Types.** `typecheck` generates the types of the web routes first. The browser jobs build with
`SKIP_BUILD_TYPECHECK=1` because of that; the images never set it.

**Dependencies.** Each job installs only the workspaces it uses (`filter` in
`.github/actions/setup-node-pnpm`). The pnpm store is not cached: restoring it takes as long as downloading it.

`lint` checks the workflows with [`actionlint`](https://github.com/rhysd/actionlint). To run it before pushing,
`brew install actionlint` and `actionlint` from the root.

Long steps use `scripts/ci-progress.sh`, which says every 30 seconds what is running. If you change the
order of the steps, correct their `CI_PROGRESS_REMAINING`.

How long each job takes and what is left to improve: [CI audit](../operations/ci-audit.md).
