# hackOS documentation

`product/` says what hackOS must do and wins over every other document. The rest says how
the code does it. Each fact has one home: link to it instead of repeating it.

To set up the project, read the [root README](../README.md). To change code, start with
[`AGENTS.md`](../AGENTS.md).

## Start here

| Document | Read it for |
|---|---|
| [User stories](./product/user-stories.md) | What each person can do, H1 to H75 |
| [Rules that never break](./product/rules.md) | Invariants, application states and queue states |
| [Architecture](./architecture.md) | How the parts fit together, what depends on what, and the big decisions |

## Features

How each part of the product works, whatever the surface.

**Before the event**

| Document | Read it for |
|---|---|
| [Event settings](./features/event-settings.md) | Dates, details and the reminder before the event |
| [Editions](./features/editions.md) | One event per year in the same installation, and what closing one does |
| [Question libraries](./features/form-libraries.md) | Reusable questions and shared catalogues, such as universities |
| [Duplicate applications](./features/duplicate-applications.md) | Finding one person's two applications and joining them |
| [Onboarding](./features/onboarding.md) | The steps after confirming a place |
| [Schedule](./features/schedule.md) | Calendar layout and editing, and activity categories |
| [Sponsors](./features/sponsors.md) | Company accounts, access and stands |
| [Sponsor planning](./features/sponsor-planning.md) | Hours that companies can claim, and their activities |

**During the event**

| Document | Read it for |
|---|---|
| [Projects](./features/projects.md) | Drafts, submission, gallery and winners |
| [Judging queues](./features/queue-groups.md) | Rooms, the draw, the order, rest and times |
| [Queues and judging](./features/queue-operator.md) | The screens that run the queues and evaluate |
| [Judging demo](./features/judging-demo.md) | The practice event for judges |
| [Help desk](./features/help-desk.md) | Helpers, requests, who is told, and coverage |
| [Meals and activity answers](./features/catering-rsvp.md) | Who is coming, and headcounts |
| [Wallet passes](./features/wallet-passes.md) | Tickets and badges in Apple and Google Wallet |
| [Live Activities](./features/live-activities.md) | Which ones exist, who gets them and how they are sent |
| [Notifications and announcements](./features/notifications.md) | What is sent, to whom and through which channel |
| [TV screens](./features/tv-screens.md) | Modes and what decides the one on screen |
| [Statistics](./features/statistics-dashboard.md) | Panels, how they are counted and who sees them |

**Campaigns (#1420)**

| Document | Read it for |
|---|---|
| [Campaigns](./features/campaigns.md) | Campaigns, their pieces and files, who receives an email and how it is sent |
| [Campaigns on the web](./features/campaigns/web.md) | What each screen does |
| [Campaign templates](./features/campaigns/templates.md) | What is copied, and the ready-made ones |
| [Pieces laid out by hand](./features/campaigns/designs.md) | The layers of a design, how every format places them and what the API refuses |
| [Planning emails and posts](./features/campaigns/planning.md) | The planned day, creating one without its campaign and the list of everything |
| [Scheduling an email](./features/campaigns/email-schedule.md) | How it goes out at a time, once, and who answers for it |
| [Social posts](./features/campaigns/social-posts.md) | What is published, what each network refuses and how it goes out |
| [Email audience](./features/campaigns/email-audience.md) | Who a campaign email is for, consent and what a count tells |
| [Social provider](./features/campaigns/social-provider.md) | The service that publishes them and what our code needs from it |
| [Discord](./features/campaigns/discord.md) | The bot of the event, where it publishes and the roles it gives |
| [Brand of the campaign pieces](./features/brand.md) | The folder of logos, drawings, colors and typefaces of each deployment (#2138) |
| [Campaign rendering](./features/campaign-render.md) | Images and videos from templates, and the worker that makes them |

**People**

| Document | Read it for |
|---|---|
| [Public profile](./features/public-profile.md) | What is shared, who sees it and moderation |
| [Contacts](./features/diary.md) | Saving people and stands by scan |
| [Content reports](./features/content-reports.md) | Reporting a project or a profile |
| [Certificates](./features/certificates.md) | Who gets one, the PDF and its verification |
| [Account deletion](./features/account-deletion.md) | What is erased and what is kept: [table by table](./features/account-deletion-data.md), [assumptions](./features/account-deletion-assumptions.md) |

**Supporting tools**

| Document | Read it for |
|---|---|
| [Translations](./features/translations.md) | How staff content is translated and reviewed |
| [Reviewer accounts](./features/reviewer-fixtures.md) | Accounts for the App Store and Google Play reviews |

## API

[`api/README.md`](./api/README.md) maps every module and its document. The route by route
reference is `/documentation` on a running API.

| Document | Read it for |
|---|---|
| [Database](./api/database-schema.md) | Where each thing is stored |
| [Changing the schema](./api/schema-changes.md) | Migrations while older versions are running |
| [Judging](./api/judging.md) | Evaluation sheets, and how waits are estimated |
| [Background workers](./api/background-workers.md) | Queues, retries and how often each one runs |
| [Realtime and caching](./api/realtime.md) | Live events, recovery and cached reads |
| [Audit trail](./api/audit-trail.md) | What an audit entry stores |
| [Idempotency](./api/idempotency-matrix.md) | What happens when a request is repeated |
| [Rate limiting](./api/rate-limiting.md) and [request admission](./api/request-admission.md) | Limits, and what is served first under load |
| [Route policy](./api/route-policy.md) | Every route and who may call it (generated) |
| [GitHub activity](./api/github-activity.md) | Linking repositories and counting activity |

## Web

[`apps/web/README.md`](../apps/web/README.md) is the way in.

| Document | Read it for |
|---|---|
| [Page structure](./web/page-structure.md) | Where code goes |
| [Layout](./web/layout.md) | Pages, headers, views and titles |
| [Components](./web/components.md) | Shared pieces and their traps |
| [Forms](./web/forms.md), [tables](./web/tables.md), [feedback](./web/feedback.md) | How each one is wired |
| [Server state](./web/server-state.md) | Reading, refreshing and reacting to live events |
| [Screens by area](./web/screens.md), [help desk](./web/help-desk.md), [onboarding](./web/onboarding.md) | Rules of specific screens |

## Mobile

[`mobile/README.md`](./mobile/README.md) has the rules of the whole app and links every area.
To run it, read [local development](./mobile/dev-setup.md). To ship it, read
[building and publishing](./mobile/release.md).

## Design

The components, with examples, are in `/design-system` on the web app. It wins over these
files, which hold what a page cannot show.

| Document | Read it for |
|---|---|
| [Principles](./design/README.md) | Brand, colour, type, accessibility and writing |
| [Web UI standard](./design/ui-standard.md) | Page types, sizes and what the checks reject |
| [Web](./design/web.md), [mobile](./design/mobile.md), [TV](./design/tv.md) | The rules of each surface |
| [Navigation](./design/navigation.md) | Who sees each section |
| [Branding and licence](../BRANDING.md) | What the open licence does not cover |

## Operations

| Document | Read it for |
|---|---|
| [Deployment](../deploy/README.md) | Images, networking, secrets, releases and rollback |
| [Environment variables](./operations/env-vars.md) | Which variable each service reads |
| [Backups and restore](./operations/backup-restore.md) | Copies, restoring and maintenance mode |
| [Email with Amazon SES](./operations/email-ses.md) | Domains, DNS and limits |
| [Observability and incidents](./operations/observability.md) | Alerts and what to do about each one |
| [Production capacity](./operations/production-capacity.md) | How many people it holds, and the memory limits |
| [Big-event readiness](./operations/big-event-readiness.md) | Checks before a large event |

## Testing

| Document | Read it for |
|---|---|
| [Tests](./testing/README.md) | What is covered and how to run it |
| [CI audit, December 2026](./operations/ci-audit.md) | Where CI time goes, and the plan to shorten the wait |
| [UI testing](./testing/ui-testing.md) | Browser and device tests, and screenshots for a PR |
