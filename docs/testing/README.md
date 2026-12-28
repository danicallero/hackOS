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

A draft pull request runs only `lint` and `typecheck`. When it is ready for review:

| Job | Runs |
|---|---|
| API | Four jobs with two parts each, and the migrations over the base branch |
| Web and mobile | Their unit tests |
| Browser | Chromium in five parts, over a production build |
| Images | Only if the change can break the Docker build (`.github/scripts/classify-pr-build.sh`) |

`.github/scripts/classify-pr-jobs.sh` leaves out the suites that the changed files cannot affect. A file it
does not know runs them all: add a rule there for a new folder. The required checks always appear, also when
their suite was left out.

Firefox, WebKit and mobile Chromium run every night and do not block anything.

Long steps use `scripts/ci-progress.sh`, which says every 30 seconds what is running. If you change the
order of the steps, correct their `CI_PROGRESS_REMAINING`.
