# CI audit, December 2026

A snapshot of GitHub Actions in this repository from 1 to 28 December 2026: where
the time goes, what each kind of change runs, and a plan to shorten the wait on a
pull request. How CI works today is in [Tests](../testing/README.md#in-ci).

- **Measured**: read from the GitHub API (3,064 runs, 26,959 jobs), job logs and
  artifacts. Unless a period is given, times are from 26–28 December, when the
  current configuration (5 browser shards, 4 API jobs) was already in place.
- **Estimated**: always marked. They come from a model that replays the real
  arrivals of those three days through 40 job slots. For today's configuration it
  gives p50 8.1 and p90 20.4 min; the real figures are 8.4 and 20.1. It cannot
  tell apart differences under 0.2 min in p50 or 1 min in p90.
- Compute is in raw job minutes. Where it says billed, each job is rounded up.

**Status.** Steps 1 to 9 of the plan are implemented, and `lint` runs `actionlint`. Three
decisions are open: requiring only `ci` in the rulesets (finding 12), the image pipeline
(findings 13 and 14) and the browser nightly (finding 15). "Today" below means before
those steps, and line numbers are those of d199c6e0d.

The first two full runs with the changes, on #2192 and with a short queue, took
[7.8](https://github.com/danicallero/hackOS/actions/runs/52325151841) and
[5.2 min](https://github.com/danicallero/hackOS/actions/runs/52327144540), with 50.9 and
47.4 min of compute. In the first one the Ubuntu mirror was slow and a browser shard spent
259 s installing Chromium. That took over 90 s in 2% of the 3,210 installs measured, so it now
stops there and uses the runner's own libraries. The p90 and the busy days stay estimates
until enough runs confirm them.

## Summary

A pull request marked ready waits **8.4 min (p50) and 20.1 min (p90)** for CI. The
p90 depends on the day: 12.3 min on 27–28 December, 26.5 on the 26th, the busiest
day of the month.

- **The browser suite sets the p50.** A browser shard finished last in 228 of 238
  full runs. The suite went from 5.0 to 21.2 min of tests per run between 19 and 28
  December. One contrast spec takes 45% of it, and every test is recorded on video
  even when it passes.
- **The job limit sets the p90.** The account runs 40 jobs at once and a full run
  has 20, up to 18 of them at the same time. On 26 December up to 194 jobs were
  waiting.
- **29% of the compute is preparation**, and about 7% more exports image caches that
  are not reused. A full run takes 65.7 min of compute and installs the dependencies 14
  times.

| | Today (measured) | After the plan (estimated) |
|---|---|---|
| p50 | 8.4 min | 5 to 5.5 min |
| p90, normal day (27–28 December) | 12.3 min | about 7 min |
| p90, peak day (26 December) | 26.5 min | about 13 min |
| p50, change that only touches mobile | 3.6 min | about 2.5 min |
| Compute | 100% | 83%, or 67% without the new runs after each merge |

On a day like the 26th there would still be a queue. With 60 slots instead of 40, the
model gives that day a p90 of about 8.5 min after the plan.

The four starting hypotheses:

| Hypothesis | Result |
|---|---|
| Queue caused by the job limit | Confirmed, only at peaks. The wait of a job is 8 s in p50, but 15% waited over a minute and 8% over five |
| Jobs chained with `needs` | Minor: about 30 s per run |
| Dependencies installed again and again | Confirmed: 14 times, about 30 s each. They run in parallel, so they cost 30 s of clock and 7 min of compute. The cache does not help (finding 5) |
| Superseded runs not cancelled | Refuted: they are, and their last job stops 16 s after the new run starts (p50). The 607 cancelled runs still used 8,345 min, 14% of CI |

The figures with 3 browser shards and `4/6` API jobs are from before 635c83f4e,
which changed both on 26 December.

## What each change runs

In the tables, "–" means it does not run and "idle" means the job takes a slot,
does nothing and ends in seconds. The columns for today were checked by running the
real detection scripts on one file of each kind.

### Pull request, today

| Change | `lint`, `typecheck` | API ×4, upgrade check | Web unit | Browser ×5 | Mobile | Images | Memory collector |
|---|---|---|---|---|---|---|---|
| Docs only | yes, always | – | idle | – | idle | – | yes, always |
| Web only | yes | – | yes | yes | idle | both, only for `public/`, configuration and top-level files | yes |
| API only | yes | yes | idle | – | idle | both, only for `test/`, configuration and top-level files | yes |
| Mobile only | yes | – | idle | – | yes | – | yes |
| Shared package | yes | yes: `packages/*` runs everything | yes | yes | yes | both | yes |
| Dependencies | yes | yes: the lockfile runs everything | yes | yes | yes | both | yes |
| Migrations | yes | yes: they are in `apps/api/` | idle | – | idle | – | yes |
| `apps/api/Dockerfile` | yes | yes | idle | – | idle | both | yes |
| `apps/web/Dockerfile` | yes | – | yes | yes | idle | both | yes |
| `deploy/docker-compose.yml` | yes | –, although two tests read it | idle | – | idle | – | yes |
| `ci.yml`, `.github/actions/` | yes | yes | yes | yes | yes | only `ci.yml` | yes |
| Other workflows | yes | – | idle | – | idle | – | yes |

A draft runs only `lint` and `typecheck`, whatever it changes. That stays.

### Pull request, proposed

| Change | `lint`, `typecheck` | API ×4, upgrade check inside | Web unit ×2 | Browser ×5 | Mobile | Images | Memory collector |
|---|---|---|---|---|---|---|---|
| Docs only | yes, always | only `docs/operations/observability.md`: a test reads it | – | – | – | – | – |
| Web only | yes | – | yes | yes, except for its unit tests | only `public/wallet-badges/`: the app bundles it | web, for the same files as today | – |
| API only | yes | yes | – | – | only `src/`: a mobile test reads it | API, only for configuration and top-level files | – |
| Mobile only | yes | – | only `theme/colors.ts`: a web test reads it | – | yes | – | – |
| Shared package, code | yes | yes | yes | yes | yes | both, only for `package.json` and `tsconfig.json` | – |
| Shared package, translations | yes | `email` | `web`, `audit`, `common` | `web`, `audit`, `common` | `mobile`, `ios-permissions`, `common` | – | – |
| Dependencies | yes | yes | yes | yes | yes | both | – |
| Migrations | yes | yes | – | – | – | – | – |
| `apps/api/Dockerfile` | yes | yes | – | – | – | API | – |
| `apps/web/Dockerfile` | yes | – | yes | yes | – | web | – |
| `deploy/` | yes | yes: two tests read it | – | – | – | API, only for `deploy/metrics/` | only `deploy/metrics/` |
| `ci.yml`, `.github/actions/`, detection scripts | yes | yes | yes | yes | yes | both | yes |
| Other workflows | yes, plus `actionlint` | – | – | – | – | – | – |

A path the rules do not know still runs everything. One final job, `ci`, always runs
and is the only required check (finding 12).

### Push to `staging` or `main`

| Change | CI suites, today | CI suites, proposed | API image | Web image | Staging deploy |
|---|---|---|---|---|---|
| Docs only | – | all | – | – | – |
| Web only | – | all | – | yes | yes |
| API only | – | all | yes, also for `test/` | – | yes |
| Mobile only | – | all | – | – | – |
| Shared package | – | all | yes | yes | yes |
| Dependencies | – | all | yes | yes | yes |
| Migrations | – | all | yes | – | yes |
| `apps/api/Dockerfile` | – | all | yes | – | yes |
| `apps/web/Dockerfile` | – | all | – | yes | yes |
| `deploy/docker-compose.yml` | – | all | – | – | yes |
| Workflows | – | all | – | – | only `build.yml` and `deploy-staging-arm64.yml` |

Today no workflow with tests runs on push. The proposal runs every suite with no path
rules, because that run is the net for whatever a pull request skipped. Images and
deploys stay as they are. A push to `main` does not deploy; `release-main.yml` runs
after its images are built.

## Findings

Savings are estimated, each one applied alone to today's configuration. Effort: **S**
is a few lines, **M** is new logic with its own tests.

| # | Finding | p50 | Compute | Risk | Effort |
|---|---|---|---|---|---|
| 1 | Video and trace recorded for every test that passes | −1.2 min | −7% | Low | S |
| 2 | The contrast spec loads each page once per theme | −0.6 min | −3% | Low | S |
| 3 | Every browser shard type-checks the web app | −0.6 min | −4% | Medium | S |
| 4 | Web unit tests are a single 281 s job | −0.3 min after 1–3 | +1% | Low | S |
| 5 | The dependency cache costs more than it saves | −0.1 min | −2% | Low | S |
| 6 | Pull request images export a cache that is not reused | 0 | −6% | Low | S |
| 7 | Path rules run suites the change cannot affect | −0.2 min, and −4 min in p90: a quarter of the changes stop needing a full run | −15% | Medium | M |
| 8 | Path rules miss files that tests read | 0 | about 0 | None | M |
| 9 | Nothing tests `staging` or `main` after a merge | 0 | +17% | None | S |
| 10 | Mobile tests start without their transform cache | 0; −1 min if only mobile changes | −1% | Low | S |
| 11 | Small jobs take a slot each | −0.1 min | −2%, 14% fewer jobs | Low | S |
| 12 | Six required checks, and a skipped one counts as passed | 0 | 0 | Low | M, needs a ruleset change |
| 13 | The image pipeline can drop a build | 0 | 0 | Low | S, deploy pipeline |
| 14 | The image pipeline spends about half of each job exporting cache | 0; staging deploy from 7.1 to about 5 min | −2,100 min a month | Low | S, deploy pipeline |
| 15 | The browser nightly tests `main` and is usually red | 0 | 0 | None | S |
| 16 | Nothing warns when a suite grows | Prevents a repeat | 0 | None | S |

**1. Video and trace.** `e2e/browser/playwright.config.ts:44,46` use
`retain-on-failure`, so Playwright records every test and deletes the recording when
it passes. Measured locally on 59 tests with two workers: 24–28% less time and
32–37% less CPU without it. The runners have no CPU to spare (load average 4 to 8.6 on
4 CPUs). Proposal: `on-first-retry`. CI already retries once, so a test that fails
still leaves its recording. What is lost is the recording of the first failure when
the retry passes: 1 test in 150 shards sampled.

**2. Contrast spec.** `e2e/browser/design-system-contrast.spec.ts:6,19-21` checks 153
entries in two themes: 306 page loads of 3.4 s, 1,028 of the 2,307 s of test time in
run [52286575857](https://github.com/danicallero/hackOS/actions/runs/52286575857).
Measured locally on 17 entries: checking both themes on one load, with the existing
`setTheme` helper, takes 24% less. Proposal: one test per entry with both themes and
soft assertions, so a failure in one theme does not hide the other. Same entries,
themes and rule: on the 32,086 elements of the 153 entries, axe measures the same
colours, sizes and ratios as on a page loaded in each theme. Together with 1: −1.6 min.

**3. Type check in the shards.** `ci.yml:364` runs `next build` in the five shards, and
the build checks types: 34 s in p50, 43 in p90 (70 builds of 14 runs). `typecheck`
already covers the same code except the route types, which only exist after a build
(`apps/web/tsconfig.json:29`). Proposal: run `next typegen` before `tsc` in
`typecheck`, and only then skip the check in the shards. The images keep it. To prove
it, `typecheck` has to fail with a route type broken on purpose.

**4. Web unit tests.** `ci.yml:287-309`: 242 s of tests in p50 and 327 in p90. About
58% of the work is starting environments and loading modules. After 1–3 this job would
be the last to finish. Proposal: two shards, and a summary job that keeps the required
name until finding 12.

**5. Dependency cache.** `.github/actions/setup-node-pnpm/action.yml:16`. In 100
sampled jobs it hit in 26%. With a hit, restoring and installing take 27.5 s; without
it, installing takes 24 s and uploading the cache another 10. Each pull request saves
its own copy of 958 MB, and the repository is at 10.31 GB of its 10 GB, so GitHub keeps
deleting them. Proposal: remove `cache: pnpm`, and install only the workspaces of each
job for the runner's own platform. Measured locally, that is 756 packages for the web
jobs, 1,096 for mobile and 1,135 for the API, instead of 1,515 for every platform's.

**6. Pull request images.** `ci.yml:541` exports the whole build cache: 177 s in the
API job and 108 s in the web one (p50). Only later runs of the same pull request can
use it, and the dependency layer was reused in 2 of 20 builds. These jobs are not
required, but they hold two slots for four minutes. In December they failed three
times, never alone. Proposal: remove `cache-to`. The `Cache Next.js build` step
(`ci.yml:346-353`) can go too: it stores 0 MB, because Turbopack does not write that
cache in Next 16.2.

**7. Path rules that run too much.** Of the 232 merges into `staging` since 20
December, 159 ran everything, 47 only mobile and 14 only the API. With rules that follow
what each suite reads, 62 of those 159 run only a part. Causes:

- `packages/*` runs everything (`classify-pr-jobs.sh:19`), including translations that a
  single app reads. It also builds both images (`classify-pr-build.sh:18`).
- `scripts/*` and `biome.json` run everything (`classify-pr-jobs.sh:19`), but only `lint`
  uses the check scripts. `scripts/check-patterns.mjs` changed in 35 of those merges.
- Any file in `apps/api/test/` builds both images (`classify-pr-build.sh:34`).

With the rules of `scripts/ci-changes.mjs`, on the same merges:

| Runs in | Everything | API | Web unit | Browser | Mobile | Images |
|---|---|---|---|---|---|---|
| Today | 69% | 76% | 73% | 73% | 89% | 72% |
| New rules | 44% | 53% | 65% | 61% | 84% | 17% |

Mobile falls the least because one of its tests reads all of `apps/api/src/`.

It needs finding 9 first, so that everything skipped still runs after the merge.

**8. Path rules that miss files.** These changes skip a suite that reads them:

| File | Read by | Skipped today |
|---|---|---|
| `deploy/docker-compose.yml`, `deploy/monitoring/hackos-alerts.rules.yml`, `deploy/scripts/backup.sh`, `docs/operations/observability.md` | `apps/api/test/mail-sender-env.test.ts:5`, `apps/api/test/observability/alert-rules.test.ts:9,17,28,39` | API |
| `apps/api/src/` | `apps/mobile/test/routes-have-an-entry.test.ts:14` | Mobile |
| `apps/mobile/theme/colors.ts` | `apps/web/src/components/common/winner-badge.test.tsx:20` | Web unit |
| `apps/web/public/wallet-badges/` | `apps/mobile/components/google-wallet-button.tsx:8,17` | Mobile |
| A file moved from `apps/api/src/` to `docs/` | Every API test | API: the diff lists only the new path |

The base of the diff is right: three dots from the target branch with the full history
(`ci.yml:490`), and deleted files are listed. The first push of a branch is not a
special case, because only pull requests start CI. No merge since 30 November let an
error through because of the first row, and none of the 266 merges since 1 December had
a move that mattered. The other rows were not checked against the history. Proposal:
add the rules, use `--no-renames`, and add a test in `lint` that finds the reads between
workspaces and fails if a rule does not cover one.

**9. No tests after a merge.** `build.yml` is the only workflow that runs on push to
`staging`, and it has no tests. A pull request can merge with checks from an older base
(`strict` is off), so only 14 of the 266 commits merged into `staging` since 1 December
have a complete green CI. The next full run is the release pull request, which failed
twice in December:
[50673512145](https://github.com/danicallero/hackOS/actions/runs/50673512145) (browser)
and [52249823481](https://github.com/danicallero/hackOS/actions/runs/52249823481) (API).
Proposal: all of CI on push to `staging` and `main`, never cancelling a run in progress.
GitHub keeps one run going and one waiting per group, so in a burst the last merge is
tested with all the previous ones in it. The release pull request would repeat the
suites on the same commit (59 complete runs in December); that is accepted at first.

**10. Mobile tests.** `ci.yml:473` uses 2 workers on 4 CPUs and keeps no cache: in one
sampled run 20 of 365 suites had finished after a minute, and 207 after two. Measured
locally on the whole suite, with more cores than a runner has: 186 s with 2 workers, 102
with 4, and 60 with 4 and the cache, which takes 19 MB. Proposal: restore the
cache saved by the runs on `staging` (needs finding 9) and use 4 workers.

**11. Small jobs.** The memory collector test (`ci.yml:543`) runs in every ready pull
request: 463 min in December, although none of the 277 branches merged since 20
December touched `deploy/metrics/`. The migration upgrade job (`ci.yml:213`) takes 59 s
for a 3 s check. Web and mobile start even with nothing to do (`ci.yml:287,451`), and
there are two summary jobs. Proposal: run the collector test when its files change, do
the upgrade check inside an API job, and keep a single final job.

**12. Required checks.** Rulesets 18589333 (`main`) and 23278863 (`staging`) require
the same six: `lint`, `typecheck`, `API integration tests`, `web unit tests`, `mobile
unit tests` and `browser critical-flow smoke`. None depends on a workflow filtered by
`paths`, so none can stay pending forever, and the summaries accept a skip only when
the detection explains it (`ci.yml:282,449`). The weak point is drafts: four of the six
show as skipped, which GitHub counts as passed. Between marking a pull request ready
and the new run appearing, it could be merged untested. It has not happened: of the 253
merged on 24–28 December, 251 had passed the six on their last commit, and #2095 and
#2096 came in with #2097. Proposal: one job, `ci`, that needs all the others and

- always runs, and fails if any of them failed or was cancelled;
- accepts a skip only if the detection said that suite was not needed;
- reports another name in a draft, so the required one stays missing until the pull
  request is ready and tested.

Order: add the job, require it in both rulesets, then remove the six. Open pull
requests need a new run to get it.

**13. Dropped images.** `build.yml:23-25` keeps one waiting run per branch and GitHub
cancels the previous one that was waiting. Each run compares only its own push
(`build.yml:51-52,75`), so the changes of a cancelled run are lost. In December 29 were
cancelled, and in four cases the next run did not build an image it should have:
9ba35950f and 948d52d44 (API), 84f077d6e and 3f3e0d8ac (web). `staging` ran the old
image until a later change rebuilt it, 0.1 to 0.4 hours after. Proposal:
[`queue: max`](https://docs.github.com/en/actions/reference/workflows-and-actions/workflow-syntax)
in the group, or compare against the last commit with a published image.

**14. Cache of the image pipeline.** `build.yml:125` and its web equivalent export for
128–134 s (API) and 92–96 s (web), in jobs of 222–266 s. The dependency layer was reused
in 1 or 2 of every 10 builds. Proposal: stop exporting it.

**15. Browser nightly.** `browser-nightly.yml:10` runs on the default branch, `main`,
where changes arrive last. It was red on 15 of 27 nights, 6 of the last 7, and on 4
nights it repeated the commit of the night before. Proposal: test `staging`, skip a
commit already tested, and fix or report what is red.

**16. Growth without notice.** The browser suite grew fourfold in nine days and no
signal said so. Proposal: `scripts/ci-browser-summary.mjs`, which already reads the
results, also shows the total time and the ten slowest specs, and warns above an agreed
limit.

## Plan

Ordered by clock time saved against risk. Each step is one commit, and its row is the
estimate with all the previous steps applied.

| Step | Findings | p50 | p90, 27–28 Dec | p90, 26 Dec | Compute |
|---|---|---|---|---|---|
| Today, measured | | 8.4 | 12.3 | 26.5 | |
| Today, model | | 8.1 | 11.2 | 27.4 | 100% |
| 1. Record only on a retry, and both themes on one load | 1, 2, 16 | 6.5 | 9.0 | 23.3 | 91% |
| 2. Type-check the web app once | 3 | 6.1 | 8.4 | 22.2 | 88% |
| 3. Web unit tests in two shards | 4 | 5.8 | 8.4 | 22.4 | 88% |
| 4. Remove the dependency cache | 5 | 5.7 | 8.2 | 21.8 | 87% |
| 5. Stop exporting cache in pull request images | 6 | 5.5 | 7.7 | 20.4 | 81% |
| 6. All of CI after each merge | 9 | 5.5 | 7.8 | 20.1 | 98% |
| 7. Transform cache for the mobile tests | 10 | 5.5 | 7.8 | 20.1 | 96% |
| 8. New path rules and the test that guards them | 7, 8 | 5.4 | 7.0 | 14.1 | 86% |
| 9. Fewer small jobs and one required check | 11, 12 | 5.3 | 6.7 | 12.9 | 83% |
| Optional: 6 browser shards and 5 API jobs | | 4.8 | 6.4 | 13.1 | 87% |

Steps 1 to 5 give almost all of the p50 and touch neither coverage nor settings. Step 8
gives most of the p90 of a peak day, because fewer jobs queue. Steps 6
to 9 must keep this order: nothing is skipped in a pull request until it runs after the
merge. Findings 13 to 15 are independent of the wait on a pull request.

Each step is validated with `actionlint` (not installed in CI today), the detection
against every row of the tables above, and a comparison of equivalent runs before and
after.

### Decisions this needs

1. Steps 1 to 5.
2. Step 6: it adds about 17% of today's compute.
3. Step 9: changing the required checks in both rulesets.
4. Findings 13 and 14: they change `build.yml`, which deploys staging.
5. Peaks: 60 slots need the repository in an organisation on the Team plan
   ([limits](https://docs.github.com/en/actions/reference/limits)).

### Considered and dropped

- **Merge queue.** GitHub offers it only in repositories owned by an organisation
  ([docs](https://docs.github.com/en/pull-requests/how-tos/merge-and-close-pull-requests/merging-a-pull-request-with-a-merge-queue)).
- **One web build shared by the shards.** They would start about 75 s later. After
  finding 3 the build fits in the time Chromium takes to install.
- **More Playwright workers per shard.** The CPU is already saturated.
- **arm64 runners.** On 24 builds of the same commit in both architectures, compiling
  took 0.96 times as long as on amd64 and checking types 1.27 times.
- **More shards now.** They lower the p50 but add jobs to the queue. It is the optional
  last row of the plan.
- **Heavy suites waiting for `lint` and `typecheck`.** It would have saved 2,075 min in
  December (41 runs) and would add about 2 min to every green pull request.
- **Not repeating `lint` and `typecheck` when a draft becomes ready.** 879 min in
  December and no clock time.
- **Turbopack build cache.** Off by default until Next 16.3
  ([docs](https://nextjs.org/docs/app/api-reference/config/next-config-js/turbopackFileSystemCache)).
  Worth another look with that upgrade.

### If the repository becomes private

December would be 85,717 billed minutes. At
[$0.006 a minute](https://docs.github.com/en/billing/reference/actions-runner-pricing)
that is about $514 a month before the minutes included in the account's plan. It is a
minimum: `ubuntu-latest` goes from 4 CPUs to 2 in a private repository
([docs](https://docs.github.com/en/actions/reference/runners/github-hosted-runners)), so
the suites would also take longer.

## Measurements

### Wall clock, green runs

| Event | Runs | p50 | p90 |
|---|---|---|---|
| Pull request ready, all | 281 | 8.4 min | 20.1 min |
| Pull request ready, all suites | 243 | 8.5 | 21.0 |
| Pull request ready, web and browser | 6 | 8.7 | 9.7 |
| Pull request ready, API and images | 10 | 4.9 | 6.7 |
| Pull request ready, mobile only | 10 | 3.6 | 3.8 |
| Pull request in draft | 178 | 2.1 | 2.9 |
| Push to `staging`, images and deploy (December) | 390 | 7.1 | 11.6 |
| Push to `main`, images (December) | 49 | 5.4 | 6.4 |
| Browser nightly, scheduled (December) | 11 | 6.4 | 9.3 |
| Backup drill, on pull requests (December) | 30 | 1.6 | 1.7 |

In the 253 pull requests merged on 24–28 December, the checks took 8.3 min in p50 and
going from ready to merged took 13.1.

### Each job, in seconds

| Job | Duration p50 / p90 | Wait p50 / p90 | Useful work |
|---|---|---|---|
| Browser shard | 360 / 453 | 8 / 466 | 69% |
| Web unit tests | 281 / 363 | 8 / 197 | 86% |
| API image | 254 / 317 | 8 / 406 | 84%, or 14% without the cache export |
| Web image | 241 / 286 | 7 / 297 | 88%, or 43% without the cache export |
| API job | 209 / 258 | 8 / 395 | 72% |
| Mobile unit tests | 169 / 194 | 8 / 293 | 75% |
| `lint` | 118 / 151 | 7 / 30 | 67% |
| `typecheck` | 88 / 101 | 7 / 27 | 53% |
| Migration upgrade check | 59 / 70 | 7 / 212 | 6% |
| Memory collector | 23 / 28 | 7 / 63 | 74% |
| Change detection | 11 / 13 | 7 / 57 | |
| Summaries | 3 / 4 | 7 / 62 | |
| On push: API image, amd64 / arm64 (p50) | 266 / 236 | 6 / 5 | |
| On push: web image, amd64 / arm64 (p50) | 232 / 222 | 6 / 5 | |
| On push: staging deploy | 93 / 106 | 7 / 14 | |

The critical path is change detection (about 20 s with its wait), the slowest browser
shard, and the summary (about 10 s).

### Steps of the slowest jobs, p50 in seconds

| Job | Containers | Set up | Before the tests | Tests or build | After |
|---|---|---|---|---|---|
| Browser shard | | 30 | 65: Chromium 32, then 33 more for the web build | 245 | |
| API job | 17 | 29 | | 147 | |
| Web unit tests | | 30 | | 242 | |
| Mobile unit tests | | 31 | | 125 | |
| `typecheck` | | 29 | | 46 | 7 |
| Migration upgrade check | 15 | 29 | | 3 | |
| API image | | 9 | | 213, with 177 exporting cache | 18 |
| Web image | | 9 | | 212, with 108 exporting cache | 10 |

### What launches the runs, December

| Origin | Runs | Compute (min) |
|---|---|---|
| CI, pull request ready, green | 759 | 38,600 |
| CI, pull request ready, failed | 139 | 8,259 |
| CI, pull request ready, cancelled by a newer run | 251 | 7,781 |
| CI, release pull request from `staging` to `main` | 66 | 3,349 |
| CI, draft | 1,235 | 2,950 |
| Build images, push | 479 | 6,169 |
| Browser nightly, 27 scheduled and 14 manual | 41 | 2,998 |
| Backup drill, release, Dependabot, Copilot | 92 | 95 |

- 86% of the CI runs come from `danicallero`, with many agents working in parallel
  worktrees, and 14% from `igarbayo`. There were 507 branches, with 3 runs per branch in
  p50 and 8 in p90, 7.6 min apart in p50.
- 23% of the CI runs repeat a commit, nearly always because the draft and the ready pull
  request each start one.
- No commit is tested by both push and pull request: CI does not run on push.
- Two workflows have no `concurrency` group, and neither needs it: the backup drill only
  runs when its own files change, and the release takes 5 s.

### Queue

While 8 or more jobs were waiting, between 36 and 40 were running. On 26 December, from
17:26 to 18:29 UTC, 40 were running and up to 194 waiting. With fewer than 16 running, at
most 2% waited over a minute.

### Tests

| Suite | Size | Notes |
|---|---|---|
| Browser | 789 tests, 2,307 s | Contrast 1,028 s; the next spec, `accessibility-audit`, 66 s |
| API | 367 files, 4,440 tests, 1,265 s | `migrations` 29 s, `rooms-one-row-migration` 28 s, `publication-worker` 21 s |
| Web unit | 471 files, 3,490 tests | Campaign pieces 22 s, deliveries 22 s, design system 15 s |
| Mobile | 365 suites, 3,166 tests | No slow suite stands out; the start is what is slow |

- **Growth.** Browser tests per run (p50): 5.0 min on 19 December, 8.5 on the 20th, 10.8
  on the 22nd, 18.1 on the 23rd and 21.2 on the 28th. Without the contrast spec it would
  be close to 12, still more than double.
- **Balance.** The browser shards take 227, 278, 273, 220 and 228 s (p50). The slowest is
  always the second or the third, where the contrast spec falls, so step 1 levels them.
  The API jobs take 148, 150, 144 and 148 s.
- **Flaky.** 1 test in 30 sampled green runs. Five failed runs passed on the same commit:
  47536503063 and 48668382032 (API), 50694820092 (web), 51058191149 and 52090035194
  (browser). A deadlock when emptying the API test database broke 2 of 344 runs
  (52071988133, 52249823481) and is fixed in 40875550c.
- **Fixed waits.** About 10 s in the whole browser suite. The longest are
  `project-workspace.spec.ts:375` (4.5 s) and `application-review-stability.spec.ts:40`
  (1.8 s).
- **Duplicates between layers.** None worth removing. Of 314 browser titles and 2,485 web
  unit titles, 2 pairs share half of their words, and each checks a different level.
- **What fails.** In 189 failed runs: browser 74, `lint` 51, API 43, `typecheck` 25,
  mobile 11, web unit 9, images 3, migration upgrade 1.

## What could not be measured

- The account's plan is not visible to the token. The limit of 40 is inferred from the
  queue and matches the Pro plan.
- The API does not say which event of a pull request started a run. Draft or ready is
  inferred from the jobs that ran.
- 6 of the 3,064 runs have no job data.
- The local tests ran on a busy Mac. Only the ratio between runs made one after another
  is used, never the absolute times. The savings on GitHub's runners are still to be
  confirmed.
- Postgres without durable writes made the API tests 12% faster in one local comparison.
  The second one failed because the machine was overloaded, so it is not in the plan.
- The duplicates were searched by title, not by what each test does.
