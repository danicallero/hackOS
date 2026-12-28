# Test coverage and execution

The functional contract is `plan/historias-hackos.md`; database and concurrency
invariants are in `plan/07-datos-relevantes-ers.md`. Tests must assert those
observable contracts, including failures and persisted side effects. A passing
suite or a story reference is not proof that every implementation branch has
been exercised.

## Suite inventory

The October 2026 audit checked discovery across 475 TypeScript/JavaScript test
files: 154 API, 127 web, 149 mobile, 3 shared, 40 browser and 2 native-device
files. Go, Kotlin, shell and Node tooling tests are additional layers.

| Layer | Command | Contract / dependencies |
| --- | --- | --- |
| API | `pnpm --filter @hackos/api test` | Real Postgres, Valkey, S3-compatible storage and Mailpit; every discovered API file belongs to exactly one shard |
| Web | `pnpm --filter @hackos/web test` | Pure models in Node; component and browser-state tests in jsdom |
| Mobile | `pnpm --filter @hackos/mobile test` | Jest/Expo models and native screen interactions; `.test.ts` and `.test.tsx` in both `lib/` and `test/` |
| Shared | `pnpm --filter @hackos/shared test` | Phone/project validation and cross-client model contracts |
| Render | `pnpm --filter @hackos/render test` | Campaign render requests, templates and engine arguments in Node, with a stand-in engine; no Chrome or FFmpeg ([campaign rendering](./campaign-render.md)) |
| Browser | `pnpm test:ui:browser` | Chromium, Firefox, WebKit and Pixel 7 profile; real browser with deterministic API/SSE fixtures |
| Native | `pnpm test:ui:native:build` then `pnpm test:ui:native` | Built development app, simulator/emulator, Metro and the documented API fixtures |
| Tooling | `node --test scripts/*.test.mjs` | Retired-runtime detection and its immutable-history exceptions |
| Deployment | `bash deploy/test-services-image-tags.sh`, `bash deploy/test-shell-syntax.sh`, `bash deploy/test-combined-env.sh` | Release tags, shell syntax and environment contract |
| Memory collector | `go test deploy/metrics/main.go deploy/metrics/main_test.go` | Real file parsing and missing-data errors |
| Container memory | `bash deploy/metrics/test-runtime.sh` | Docker/cgroups, measured RAM/swap ceilings and non-root collector |
| Android Live Updates | `cd apps/mobile/android && ./gradlew testDebugUnitTest` | Generated Expo Android project, SDK/Gradle and the module's Kotlin/JUnit tests |

The full browser/device setup and fixture contract are in
[UI testing](./ui-testing.md). Device, Kotlin and container-runtime checks need
their actual toolchains; Jest mocks do not substitute for those results.

## Behavior map

The audit reviewed test discovery and assertions throughout the inventory and
checked the following critical contracts against their implementation and
normative stories. These paths are starting points, not exclusive ownership:
features often have additional component and browser suites.

| Contract | Main behavioral coverage |
| --- | --- |
| H1–H6 registration, verification, session recovery and language | `api/test/identity/auth-flows.test.ts`; web session/i18n and mobile auth/session suites |
| H7–H10 capability resolution, user edits, roles and invitations | `api/test/identity/roles.test.ts`, `profile.test.ts`, `invites.test.ts`; route-policy ledgers; web/mobile navigation and permission suites |
| H11–H15 application forms, review, decisions and confirmation | `api/test/applications/`; schema validation, capacity, retries, deadlines, staff overrides and immutable form versions |
| H57 reviewer visibility without decision authority | `api/test/applications/lifecycle.test.ts`: internal/sent pool reads, filtered lists, rejection of individual/batch decision mutations and overrides, unchanged responses/audit/outbox/tokens |
| H16–H21 project lifecycle, teams, gallery and corrections | `api/test/projects/`; draft revision conflicts, form snapshots, windows, memberships, challenge intent and gallery visibility; project browser suites |
| H22–H26 accreditation, badges, attendance and scans | `api/test/logistics/`; duplicate/concurrent scans, badge replacement, backdated scans, operational history and scanner sync; mobile scanner DB/sync/UI suites |
| H27 statistics | `api/test/statistics/`, logistics stats and application statistics panels; web statistics model/browser suites |
| H28 Wallet | Logistics wallet/scoped/offline suites; web Wallet buttons and mobile platform/cache/UI tests; real provider delivery remains external |
| H29–H40 queue/judging | `api/test/queue/`; state errors, simultaneous winners, shared-member exclusion, ordering, pause/refill, no-shows, collaborative scoring and exports; judging browser suites |
| H41–H42 screens | `api/test/queue/tv.test.ts`; web TV models/rendering and browser winner-reveal scenarios |
| H43–H46 sponsors/challenges/rooms | `api/test/sponsors/`, `challenges/`, queue groups and room-assignment suites; enterprise-scoped visibility and mutations |
| H47–H49/H59 schedule/public content/audiences | Logistics schedule suites, `public-content.test.ts`, event suites; web/browser schedule and native schedule screens |
| H50–H52 announcements/preferences/delivery | `api/test/notifications/`; real SMTP, retries/dead letters, channel selection, scheduled/concurrent reminders and push adapter boundaries |
| H53 audit/invariants/realtime | Domain mutation assertions, route-policy ledgers, transaction/concurrency/idempotency suites and SSE isolation/backpressure/recovery tests |
| H54 export/removal/privacy | `api/test/exports/`, identity removal and directory suites; scoped files, pending exit, irreversible cleanup, retention, retries and idempotency; client cleanup/session suites |
| H55 native application | Mobile navigation, storage, scanner, recovery and screen suites; Detox for actual native inputs and restart/replay |
| H56 sponsor file sharing | Application file/export and batch-export suites; saved consent, download authority and immutable forms |
| H58 sponsor FAQ | `api/test/sponsors/sponsor-faq.test.ts` |
| H60 winners | Challenge winner-publication, project gallery and browser winner/TV suites; scheduled reveal and no early disclosure |
| Demo fixture compatibility (#1021) | `api/test/seed-mock.test.ts`: fresh migrations, bootstrap-optional seed, reruns, forms, rosters, native-project eligibility and enterprise-owned rooms |
| Realtime reader lifecycle | Mobile `use-stream-refresh.test.tsx`: one refresh per burst, latest callback, disabled subscriptions and cleanup of pending refreshes on unmount |

Paths starting `api/test/` are relative to `apps/`. Match expected behavior to
the assertions and production code when extending this map; do not use story
mentions, test counts or mock call counts as a replacement for domain outcomes.

## Running API tests locally

API tests use real Postgres and Valkey. The runner finds every
`apps/api/test/**/*.test.ts` and splits them into eight shards of similar length,
counting the tests in each file, so a new file needs no registration. The suites
that read Mailpit stay in one shard, because they clear its inbox. Each shard
resets and migrates its own `hackos_test_shard_N` database and runs files
serially, then drops its database. Between tests, `truncateAll` empties only the
tables that have rows.
The runner creates/reuses a separate `${S3_BUCKET:-hackos}-shard-N` bucket for
each shard locally and in CI, checking storage before launching the suites.
It waits for every shard to finish before reporting aggregate failures.
Use `pnpm --filter @hackos/api test:serial test/<file>.test.ts` for focused runs.
For isolated local services, set `TEST_DATABASE_URL`, both `TEST_VALKEY_URL` and
`VALKEY_URL`, the `S3_*` variables, and `SMTP_HOST`/`SMTP_PORT`. Set
`TEST_MAILPIT_URL` to that SMTP server's Mailpit HTTP origin (default
`http://localhost:8025`): email tests clear that inbox, so never point it at a
shared instance. Keep unrelated dev-server variables such as `WEB_URL` unset
when running tests that assert the default local origins.
The full runner assigns each shard a separate Valkey logical database, starting
at the database in `TEST_VALKEY_URL` (otherwise `VALKEY_URL`, default 0). The
base index must leave room for eight databases within 0–15. Standalone serial
suites retain their domain defaults unless overridden. Concurrent full runs
need distinct database names, bucket prefixes and Valkey database ranges.

## Audit fixes and runtime policy

- The story-ID guard excludes only the generated Expo native project roots;
  checked-in native module sources remain scanned. This avoids linting third-party
  Pods/Gradle output after device verification.
- Mobile discovery previously omitted `lib/screen-header-options.test.tsx`.
  Its five native header tests now run, with no replacement or weakened checks.
- Shared contract tests and the Go memory collector now run in the lightweight
  CI job, alongside the existing lint and deployment-shell checks.
- Read-only reviewer tests now exercise the complete H57 decision boundary,
  including the absence of response, audit, notification and token mutations.
- Refresh-hook tests use controlled timers instead of real jitter sleeps.
  Their probe calls the actual hook unconditionally, so cleanup/rerender tests
  cannot pass merely because an optional observer was absent.
- The seed smoke test resets the isolated test database's schema like global
  setup instead of creating/dropping another database. It still applies every
  migration and runs the real seed commands, while avoiding an extra database
  checkpoint cycle during cleanup.
- Each API shard receives a separate Valkey database derived from the configured
  base URL, alongside its own Postgres database and S3 bucket.
- CI runs the eight API shards in four matrix jobs, two per runner, each job with its
  own services. `API_TEST_JOB=1` through `4` selects one pair; omitting it runs all
  eight locally. The migration upgrade check runs in the first of those jobs, before
  its tests.
- Every API shard uses its own S3 bucket locally as well as in CI. Storage is
  checked/provisioned before suites launch with bounded requests; it is not
  silently skipped when unavailable. Failed runs wait for every shard before
  reporting aggregate errors.
- Web model suites avoid starting jsdom; browser-state suites keep it. Browser
  CI uses five isolated shard jobs with two workers each, against a production Next.js server; web unit CI uses two
  shard jobs; mobile CI uses four workers,
  preserving file/test isolation and all
  current assertions. Native builds compile the host simulator architecture. Device acceptance and
  Android native-module runs stay manual release checks; full CI retains the
  fast mobile Jest suite. Detox limits discovery to its device-test directory
  and avoids Watchman recrawls over generated native output.

Measure full successful runs before claiming a runtime improvement. Cold
compilation, competing builds, disk pressure and missing dependencies distort
comparisons. Keep real-clock tests where server TTL expiry is the behavior
under test; replacing Valkey expiry with fake JavaScript time would remove the
integration guarantee. Keep timeouts and coverage intact when tuning workers.

## CI workflow files

`lint` checks every workflow with [`actionlint`](https://github.com/rhysd/actionlint),
pinned by version and checksum. To run it before pushing, install it
(`brew install actionlint`) and run `actionlint` from the root.

## CI dependencies

Each job installs the workspaces it uses (the `filter` of
`.github/actions/setup-node-pnpm`; `lint` and `typecheck` install them all) and the
binaries of the runner's own platform, although `pnpm-workspace.yaml` also lists
those of developers' machines. The pnpm store is not cached: restoring it takes as
long as downloading it, and every pull request would save a copy of almost 1 GB.

The mobile suite does keep a cache: the modules Babel compiles, most of them from
React Native and Expo. The run after each merge compiles all of them and saves the
result; pull requests read the newest one.

## CI image builds

The pull-request `image build (api|web)` jobs (not required checks) only run when a
change can break that image alone: its Dockerfile, `.dockerignore`, the
lockfile and workspace files, patches, the `package.json` and build-tool config of
the app and of `packages/`, `apps/web/public`, `deploy/metrics` or an unlisted file at
the app's top level (`scripts/ci-changes.mjs`). Source changes under `apps/api/src`,
`db`, `scripts`, `assets`, `apps/web/src` and `packages/shared/src` are compiled by the CI jobs (`tsup` in the
migration upgrade check, `next build` in the browser shards) and by the post-merge
`Build images` workflow. The two images build in parallel. They read the layers that
`Build images` cached and save none of their own.

## CI triggers

| Event | What runs |
|---|---|
| Draft pull request | `lint` and `typecheck`. Marking it ready lets this run finish |
| Ready pull request | The suites its changes can affect. A newer commit cancels the run |
| Push to `staging` or `main` | Every suite, whatever changed. Nothing in progress is cancelled |

The run after a merge covers what the pull request skipped, and what two pull
requests break together: neither had to be up to date with the other. In a burst
of merges GitHub keeps one run going and only the newest waiting, so the last one
tests all of them. `Build images` builds the images of those pushes, so CI does not.
The migration upgrade check starts from the target branch in a pull request, from
`main` after a merge into `staging`, and from the previous commit after one into `main`.

## CI path filtering

In a pull request, the `detect build-relevant changes` job in `ci.yml` passes the
changed paths to `scripts/ci-changes.mjs`. Its table says what each path needs: the
API shards, the web unit tests, the browser smoke, the mobile unit tests, each image
and the memory collector's container test. The first rule that matches decides, a path
without a rule needs all of them, and a moved file counts at both ends. `lint` and
`typecheck` always run.

A rule follows what a suite reads, not only its folder: API tests read `deploy/`, a
mobile test reads the API's source, and each translation file belongs to the apps
that load it. `pnpm check:ci`, part of `pnpm lint`, checks one path of each kind. It
also looks for the files of other workspaces that a suite names, and fails when the
rule of one leaves that suite out: add it to the rule.

If the detection itself fails, every suite runs.

## CI result

The last job, `ci`, passes when every other job passed or was skipped for a reason
that `scripts/ci-gate.mjs` knows: the detection said the change does not need it, the
pull request is a draft, or the run follows a merge, where there is nothing to detect
and `Build images` builds the images. GitHub counts a skipped check as passed, so this
job is what notices one that should have run. In a draft it reports as `ci (draft)`,
so a ruleset that requires `ci` waits for the complete run.

The rulesets still require `lint`, `typecheck`, `API integration tests`, `web unit
tests`, `mobile unit tests` and `browser critical-flow smoke`. Three jobs exist only to
report those names for their shards; remove them when both rulesets require `ci` alone.

## CI progress logs

Queue-group fixture checks settle all parallel graph reads before returning a
verdict, including malformed or mixed groups. An early rejection must not leave
room/enterprise reads running after the request or into the next test's cleanup
(`TRUNCATE` can otherwise deadlock against those reads).

Long-running command steps in `CI` use `scripts/ci-progress.sh`. Logs include the
phase name, later phases in that job, start/end timestamps, exit status and
elapsed time. CPU count is logged at startup; a heartbeat every 30 seconds
includes runner load and available memory on Linux so a quiet
compiler or integration test is distinguishable from a finished command.
Dependency installation uses the same heartbeat. Checkout and other action
steps expose their own progress in the Actions timeline.
The jobs that only add up results print them directly.

Keep each command's `CI_PROGRESS_LABEL` and `CI_PROGRESS_REMAINING` metadata
aligned with the job's step order when changing the workflow. Remaining phases
describe the normal path; GitHub marks later steps skipped when a command fails.
The wrapper preserves the command's failure status and stops its monitor on exit.

API shards already use verbose Vitest output; web Vitest and mobile Jest also
print individual results in CI. Browser logs additionally show completed and
remaining tests, active tests and durations, with JSON timings and failure
diagnostics uploaded afterward; see [UI testing](./ui-testing.md).
Parallel jobs' overall state remains visible in the workflow's Actions job list.

The web jsdom project loads `apps/web/test/setup.ts`: it enables React's act
environment before each test and wraps Testing Library DOM events in `act`,
preserving each event callback's result. Tests must also await asynchronous
interactions, timers and manually resolved work inside `act` before asserting
the resulting state. Warnings are not filtered or suppressed.

## Verification limits

Browser fixtures verify client interactions and errors, not compatibility with
a live API. API integration tests verify server behavior, not physical camera,
NFC, iOS toolbar, SQLite/OS scheduling, APNs delivery or Android notification
rendering. Physical hardware and provider checks remain release acceptance work.

The October audit passed all 154 API suites (1,633 tests), 127 web suites
(755 tests), 149 mobile suites (1,203 tests), shared contracts, Go collector,
Node tooling and deployment shell checks. The complete browser run passed 346
cases with 44 profile-specific skips and two WebKit failures; after fixing the
real download fixture and SVG hover coordinates, all 12 affected cases passed
across the four profiles.

The host-architecture iOS build, native sign-in smoke and seven Android
Live Updates unit tests passed, including the typed email and secure-password
value assertions. Native accreditation passed against the real API. The meal and
recordable-activity device scenarios remain blocked: tapping the SwiftUI
"Enter code manually" button shows no text prompt to Detox on this simulator
(a repeated tap did not help). Restart/replay acceptance and the 503-proxy
plumbing are therefore unverified. Container runtime checks require Docker, unavailable on this host.
