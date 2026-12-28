# hackOS — architecture docs

Living documentation for how the current code implements the product. The
normative functional source of truth remains `plan/historias-hackos.md`
(stories H1–H75) and `plan/07-datos-relevantes-ers.md` (hard invariants);
this folder explains *how* the code implements the relevant slices. If a doc
here disagrees with `plan/`, the plan wins and the doc (or the code) is the bug.

Reading order for a new agent/contributor: [`AGENTS.md`](../AGENTS.md)
(entry point, prescribed reads) → `CLAUDE.md` (conventions every change must
follow) → root [`README.md`](../README.md) (setup) → the **one-paragraph
orientation** below → whichever module doc matches your task.

**One-paragraph orientation.** hackOS is a Fastify API (`apps/api`, raw SQL,
no ORM) plus a Next.js web app and an Expo mobile app, all reading/writing the
same Postgres database and sharing capability names and realtime event names
from `packages/shared`. Every domain (identity, applications, projects, queue,
logistics, notifications, help desk and the rest registered in
`apps/api/src/modules/index.ts`) lives in its own `apps/api/src/modules/<domain>/` directory and follows the
same conventions: capability-based authorization (never role checks),
audited mutations in the same transaction as the write, `SELECT ... FOR
UPDATE` + idempotency keys on state transitions, and SSE realtime fan-out
through Valkey. [`api-reference.md`](./api-reference.md) is the map of what
each module owns and where those conventions live in code; the rest of this
folder goes deeper on one system, module, or client at a time.

## Index

One line per doc. Each topic has one home: link to it instead of restating it.

### Start here

| Doc | Read it for |
|---|---|
| [Branding and licensing](../BRANDING.md) | What the AGPL does not cover (HackUDC/GPUL brand and artwork) and where each brand asset lives |
| [API reference](./api-reference.md) | What each `apps/api` module owns and the conventions shared by all of them |
| API modules | [access](./api/access.md), [applications](./api/applications.md), [errors](./api/errors.md), [identity](./api/identity.md), [logistics](./api/logistics.md), [notifications](./api/notifications.md), [projects-and-queue](./api/projects-and-queue.md), [realtime](./api/realtime.md), [reporting](./api/reporting.md), [sponsors](./api/sponsors.md) |
| [Architecture & infrastructure](./architecture.md) | Services, network boundary, state ownership, scaling and the big decisions |
| [Database](./database-schema.md) | Where each thing is stored, which table is the truth, what every table is and the rules that surprise |
| [Changing the schema](./schema-changes.md) | Migrations step by step, and how to change tables while older versions are running |
| [Design system, UI & UX](./DESIGN.md) | Cross-surface principles, domain states, accessibility and copy rules |
| [Web design rules](./design-web.md) | Edition, tokens, brand, layout, overlays and other web rules |
| [Mobile design rules](./design-mobile.md) | Component contract, tokens, editors, wallet, Live Activities |
| [TV design rules](./design-tv.md) | Venue and kiosk screens |
| [Web UI standard](./ui-standard.md) | The web component contract: page types, sizes, components, action intention, motion, enforced bans |
| [Navigation](./navigation.md) | Capability-to-workspace mapping on web and tabs on mobile |
| [Test coverage and execution](./testing.md) | Suite inventory, coverage map and runtime policy |
| [UI testing](./ui-testing.md) | Browser and native UI tests, selectors, and screenshots on UI PRs |

`/documentation` (Swagger UI) is the route-by-route reference, generated from
route schemas. Root [`README.md`](../README.md) covers local setup,
[`apps/web/README.md`](../apps/web/README.md) the web component library.

### Cross-cutting API systems

| Doc | Read it for |
|---|---|
| [Audit trail](./audit-trail.md) | What an audit entry stores, private-value minimization, autosave grouping (H53) |
| [Background workers](./background-workers.md) | BullMQ queues, retries, dead letters and the sync-vs-async map |
| [Idempotency matrix](./idempotency-matrix.md) | Retry classification of every state-changing route |
| [Rate limiting](./rate-limiting.md) | The Valkey-backed limiter, limits per endpoint class, fail-open behavior |
| [Realtime transport](./realtime-transport.md) | The multiplexed stream, scopes, recovery and metrics |
| [Request admission](./request-admission.md) | P0–P3 priority lanes, reserved capacity and shedding |
| [Route-policy ledger](./access-control-route-ledger.md) | Generated list of every route and its access policy |

### Domains

| Doc | Read it for |
|---|---|
| [Sponsor planning](./sponsor-planning.md) | Claimable schedule slots, company activities and how they stay in sync (H68, H69) |
| [Account deletion](./account-deletion.md) | Data inventory, retention boundary and anonymization flows (H54) |
| Account removal detail | [data lifecycle by table](./account-deletion/data-lifecycle.md), [assumptions ledger](./account-deletion/assumptions.md) |
| [Attendance certificates](./certificates.md) | Policy, variants, PDF, verification code, override and revoke |
| [Campaigns](./campaigns.md) | Campaigns per edition, their versioned pieces, uploaded images and videos, permissions and the model that deliveries will follow (#1420) |
| [Campaigns on the web](./campaigns/web.md) | What each campaign screen does: files, pieces, emails, sending and social posts (#1420) |
| [Edition brand](./brand.md) | The logos and drawings of each edition: their slots, what an upload must be and who can change them (#2138) |
| [Campaign rendering](./campaign-render.md) | The render contract, the seven formats, the HyperFrames command line and the template lab (#1420) |
| [Catering and activity RSVPs](./catering-rsvp.md) | Per-activity answers, exclusions and headcounts |
| [Content reports](./content-reports.md) | Reports of projects and profiles, and the organizer inbox (H18) |
| [Duplicate applications](./duplicate-applications.md) | Finding one person's two applications, merge proposals and the applicant's choice (H13, H54) |
| [Event config & Wallet pass](./event-config-wallet.md) | The settings of each edition, pass rendering and the scoped-token page |
| [Event diary](./diary.md) | Saving people and sponsor stands by scan, privacy rules, stand tags (#935) |
| [GitHub activity](./github-activity.md) | Repo linking through the GitHub App, activity tracking, TV ranking |
| [Help desk](./help-desk.md) | Helper profiles, availability, routing, claims, coverage (H61–H67) |
| [Help desk client contract](./help-desk-contract.md) | Request/response contract the web and mobile clients rely on |
| [Judging timing](./project-lifecycle-audit.md) | Track targets, preparation allowances, timing rules (H30, H33–H37) |
| [Live Activities / Live Updates](./live-activities.md) | State builders, device registry, push worker, APNs/Android formats (#966) |
| [Multi-edition support](./multi-edition-plan.md) | Editions, roles per edition, `X-Edition`, read-only closed editions, closing effects |
| [Native projects](./projects.md) | Drafts, snapshots, phases, gallery, invitations, winners |
| [Translations](./translations.md) | Review dialog, Translations page, translation memory and provider for every multilingual text (H50) |
| [Notifications & announcements](./notifications.md) | Announcement model, targeting, and the outbox/dispatch pipeline (H50–H53) |
| [Scheduling a campaign email](./campaigns/email-schedule.md) | How an approved email goes out at a time, once, and who answers for it (#1420) |
| [Discord](./campaigns/discord.md) | How any event sets up its bot, where it can publish and what stops duplicates (#1420) |
| [Social posts](./campaigns/social-posts.md) | What a social delivery publishes, what each network refuses and how it goes out (#1420) |
| [Social provider](./campaigns/social-provider.md) | Which service publishes campaign pieces on social networks, and the contract our code needs from it (#1420) |
| [Onboarding](./onboarding.md) | Edition identity, resumable steps, RSVP answers, mentor publication |
| [Public profile](./directory.md) | The opt-in profile, who sees it, moderation (#934) |
| [Sponsors](./sponsors.md) | Sponsor records, merchandising and H71 cross-company read boundaries |
| [Question-owned libraries](./form-libraries.md) | Library fields, participant proposals, curation |
| [Queue groups](./queue-groups.md) | Enterprise-scoped grouping of challenges into shared judging queues (H46) |
| [Judging demo](./judging-demo.md) | Practice Judging in the browser: data seam, simulation engine, tutorial (H29-H39) |
| [Queue operator console](./queue-operator.md) | Arrival board, team search, capability-gated actions |
| [Schedule calendar](./schedule-calendar.md) | Staff list/calendar views and interactions (H70) |
| [Schedule rundown research](./schedule-rundown-research.md) | How programme tools show time and overlaps, and what hackOS takes from them (H47, H70) |
| [Schedule categories](./schedule-categories.md) | The activity-kind registry and how to add or retire a kind |
| [Sponsor planning, web](./sponsor-planning-web.md) | The company's Before the event list, Home's next step, missing challenge content and merchandising visibility (H73) |
| [Statistics dashboard](./statistics-dashboard.md) | Scopes, panel catalog, aggregation, statistics ACLs |
| [Synthetic reviewer fixtures](./reviewer-fixtures.md) | Isolated reviewer accounts for store review |
| [TV screens](./tv-screens.md) | Modes, manual/default precedence, the combined live screen |

### Web

| Doc | Read it for |
|---|---|
| [Accessibility audit](./accessibility-audit.md) | The 2026-11-01 audit: fixed defects, per-route coverage, limits |
| [Usability audit](./usability-audit.md) | Open items and decisions from the 2026-12-14 walkthrough |
| Web conventions by topic | [accounts](./web/accounts.md), [applications](./web/applications.md), [components](./web/components.md), [feedback](./web/feedback.md), [forms](./web/forms.md), [layout](./web/layout.md), [page-structure](./web/page-structure.md), [project-screens](./web/project-screens.md), [public-pages](./web/public-pages.md), [schedule-screens](./web/schedule-screens.md), [server-state](./web/server-state.md), [tables](./web/tables.md) |
| [Logistics, web](./logistics-web.md) | Overview, person corrections and what is left to the mobile app (H22–H26) |
| [Help desk, web](./help-desk-web.md) | Web screens for helpers, requests, inbox and coverage |
| [Onboarding, web](./onboarding-web.md) | The `/onboarding` journey and organizer settings |
| [Onboarding social sharing](./onboarding-social-sharing.md) | The share step's card component |

### Mobile

| Doc | Read it for |
|---|---|
| [Mobile app](./mobile.md) | App-wide rules and the map of areas |
| Mobile by area | [shell](./mobile/shell.md), [adaptive](./mobile/adaptive.md), [ui](./mobile/ui.md), [auth](./mobile/auth.md), [account](./mobile/account.md), [profiles](./mobile/profiles.md), [diary](./mobile/diary.md), [wallet](./mobile/wallet.md), [projects](./mobile/projects.md), [schedule](./mobile/schedule.md), [notifications](./mobile/notifications.md), [help-desk](./mobile/help-desk.md), [scanner](./mobile/scanner.md), [nfc](./mobile/nfc.md), [operator](./mobile/operator.md), [live-activities](./mobile/live-activities.md), [live-updates-android](./mobile/live-updates-android.md), [api](./mobile/api.md), [testing](./mobile/testing.md) |
| [Mobile surface states](./mobile-surface-states.md) | Loading/empty/error/refresh matrix per route and sheet |
| [RouterTabs](./router-tabs.md) | The reusable tab shell: API, Liquid Glass, overflow, safe areas |
| [Builds and release](./mobile-release.md) | Index of the three runbooks below |
| [Local dev and builds](./mobile-dev-setup.md) | EAS profiles, prebuild, local and cloud compilation |
| [Credentials](./mobile-credentials.md) | Signing, push and Wallet certificates |
| [Store release](./mobile-store-release.md) | Artwork, privacy declarations, submission checklist |

### Deployment and operations

| Doc | Read it for |
|---|---|
| [Deployment runbook](../deploy/README.md) | Images, protected workflows, networking, secrets, rollout, rollback |
| [Environment variables](./env-vars.md) | Which variable reaches which Compose service |
| [Backups and restore](./backup-restore.md) | S3 backups, restore flow, the maintenance lock |
| [Email with Amazon SES](./email-ses.md) | Sender subdomains, DNS, SES setup |
| [Observability and incidents](./observability.md) | Alerts and their runbooks, public probe, error logs, fault drills, launch checklist |
| [Production capacity](./production-capacity.md) | The 500-connection model, RAM ceilings, Grafana signals |
| [Big-event readiness](./big-event-readiness.md) | Pre-event checklist for ~600 concurrent identities |
