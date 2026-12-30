# hackOS

hackOS is the platform that runs [HackUDC](https://hackudc.com), the hackathon
organized by [GPUL](https://gpul.org) in A Coruña. It covers the whole event
from one place: applications, check-in, meals, schedule, help desk, projects,
judging, sponsors and the screens at the venue.

It is a web app, a mobile app for iOS and Android, and the API behind both, in
Spanish, Galician and English. The first event it will run is HackUDC 2027,
from February 26 to 28.

[Web app](https://os.hackudc.com) |
[App Store](https://apps.apple.com/app/id6790912214) |
[Google Play](https://play.google.com/store/apps/details?id=com.hackudc.os) |
[Android APK](https://github.com/danicallero/hackOS/releases/tag/android-apk) |
[Design system](https://os.hackudc.com/design-system) |
[Documentation](docs/README.md)

![A team being called to present: on the TV at the venue, on the team's phone and on the judges' screen](docs/images/cover.webp)

## Contents

- [What it does](#what-it-does)
- [How it works](#how-it-works)
- [Run it locally](#run-it-locally)
- [Development](#development)
- [Deployment](#deployment)
- [Documentation](#documentation)
- [Use it for your own event](#use-it-for-your-own-event)
- [License](#license)

## What it does

In 2026 HackUDC needed six tools, and the same schedule and challenges had to
be typed into several of them. hackOS replaces them with one database and one
account per person.

| In 2026 | In hackOS |
|---|---|
| Google Sheets | Schedule and run of show |
| Directus | Public pages, venue screens and sponsors |
| FastTrack | Queues, rooms and judging |
| A separate staff app | Check-in, meals and attendance scanners |
| Grafana | Statistics |
| Devpost | Project submissions, gallery and winners |

### Before the event

- **Applications.** Configurable forms, review with scores, duplicate
  detection, waitlist, and decisions that stay hidden until they are sent.
- **Confirmation and tickets.** Accepted people confirm their place before a
  deadline and add the ticket to Apple Wallet or Google Wallet.
- **Sponsors.** Each company has a portal for its profile, challenges, talks
  and merchandise.

### During the event

<table>
  <tr>
    <td width="50%"><img src="docs/images/scanner.webp" alt="Three phones with the scanner, at the door and at lunch"></td>
    <td width="50%"><img src="docs/images/judging.webp" alt="The judging desk of a room and the TV with the teams at each door"></td>
  </tr>
  <tr>
    <td valign="top"><b>Check-in, meals and attendance.</b> Volunteers scan tickets and wristbands with their own phones. The scanner shows dietary needs and keeps working without a connection.</td>
    <td valign="top"><b>Queues and judging.</b> The next team is called automatically, skipping any with a member in another room. Judges fill in the same sheet together, and teams see their position and estimated time.</td>
  </tr>
  <tr>
    <td><img src="docs/images/schedule.webp" alt="The schedule on the web and on a phone"></td>
    <td><img src="docs/images/help-desk.webp" alt="Help requests on the web and on a phone"></td>
  </tr>
  <tr>
    <td valign="top"><b>Schedule.</b> The same schedule on the web, the app and the TVs, with reminders for the activities each person chooses.</td>
    <td valign="top"><b>Help desk.</b> Participants describe the problem and where they are. Mentors who know the topic are notified and say when they are on their way.</td>
  </tr>
  <tr>
    <td><img src="docs/images/tv-control.webp" alt="The page that controls the TVs, next to a TV"></td>
    <td><img src="docs/images/gallery.webp" alt="The project gallery"></td>
  </tr>
  <tr>
    <td valign="top"><b>Venue screens.</b> One page decides what every TV shows: rooms, schedule, sponsors, wifi or project activity.</td>
    <td valign="top"><b>Projects.</b> Teams write and submit their project here. Submitted projects go to a gallery, and winners stay private until they are published.</td>
  </tr>
</table>

All the people, companies and projects in these images are made up.

### After the event

- Attendance certificates that anyone can verify, for participants with enough
  hours.
- Statistics, CSV exports, and personal data export and account deletion.
- Accounts carry over to the next edition, and past projects stay online.

## How it works

```mermaid
flowchart TB
    web["Web app and TVs<br/>Next.js"] <--> api
    mobile["Mobile app and scanners<br/>Expo"] <--> api
    api["API<br/>Fastify"] --> pg[("Postgres<br/>source of truth")]
    api --> vk[("Valkey<br/>realtime and job queues")]
    api --> s3[("MinIO<br/>files")]
    worker["Worker<br/>email, reminders, scheduled jobs"] --> pg
    worker --> vk
    worker --> s3
```

| Part | Path | Built with |
|---|---|---|
| API and worker | [`apps/api`](apps/api) | Fastify 5, Zod, Better Auth, BullMQ, raw SQL on Postgres 17 |
| Web app and TVs | [`apps/web`](apps/web) | Next.js 16, React 19, Tailwind CSS 4, shadcn/ui |
| Mobile app | [`apps/mobile`](apps/mobile) | Expo Router, React Native, SQLite, native widgets and Wallet |
| Shared contracts | [`packages/shared`](packages/shared) | Permission names, realtime events and rules used by every app |
| Campaign images and videos | [`apps/render`](apps/render) | HyperFrames, from the command line |

These decisions explain most of the code:

- **Postgres is the only source of truth.** Valkey can be emptied without
  losing data: pending emails, notifications and retries are rows in Postgres.
- **Access depends on permissions, never on role names.** Each role is a set of
  permissions, and one account can hold several roles. The web and the app show
  only the areas that person can use.
- **One change at a time.** A queue transition locks its rows, so when two
  judges press the same button, one of them wins and nobody is called twice.
- **Scans can be repeated safely.** The phone saves each scan with an id before
  sending it, and sends it again with the same id until the server answers. A
  repeated request does not count a meal twice.
- **Screens are told that something changed.** The API sends an event and each
  screen asks again for the part it needs.
- **Sensitive changes are audited** in the same transaction that makes them.

[`docs/architecture.md`](docs/architecture.md) has the full picture, including
how the API modules depend on each other.

## Run it locally

You need [Node.js](https://nodejs.org) 22 or newer,
[pnpm](https://pnpm.io) 10 and [Docker](https://docs.docker.com/get-docker/).

```sh
git clone https://github.com/danicallero/hackOS.git
cd hackOS
pnpm install
pnpm infra:up     # Postgres, Valkey, MinIO and Mailpit, in Docker
pnpm migrate      # create the database tables
pnpm dev          # API and web, with reload
```

No environment file is needed. To change a port or a credential, copy
[`.env.example`](.env.example) to `apps/api/.env` and edit what you need.

| Service | Address |
|---|---|
| Web app | <http://localhost:3001> |
| API | <http://localhost:3000> |
| API reference | <http://localhost:3000/documentation> |
| Email inbox (Mailpit) | <http://localhost:8025> |
| File storage (MinIO) | <http://localhost:9001> |

Local email never leaves your computer. Verification links and every other
message arrive in Mailpit.

### Create the first administrator

```sh
pnpm --filter @hackos/api superadmin:create \
  --email admin@example.com --password 'choose-a-local-password' \
  --name Local --surname Admin
```

Sign in at <http://localhost:3001/login> with that email and password. This
account has every permission, and it can only be managed from the command line
(H8). The other commands need the address of the database:

```sh
export DATABASE_URL=postgres://hackos:hackos@localhost:5433/hackos
pnpm --filter @hackos/api superadmin:list
pnpm --filter @hackos/api superadmin:grant --email admin@example.com    # an account that already exists
pnpm --filter @hackos/api superadmin:revoke --email admin@example.com
```

Creating or granting a second administrator needs `--allow-existing-admin`, and
the last one cannot be removed. Every change is written to the audit log. On a
server, use `/opt/hackos/services.sh <environment> superadmin`
([`deploy/README.md`](deploy/README.md)).

### Demo data

To work with something on the screen, fill a disposable local database with
invented people, companies, applications, projects and rooms:

```sh
pnpm --filter @hackos/api seed
pnpm --filter @hackos/api seed:mock
```

These accounts have no password, so sign in with the administrator you created
above. [`docs/testing/ui-testing.md`](docs/testing/ui-testing.md#demo-data-for-local-screenshots)
explains what each command creates.

### Start the mobile app

`pnpm dev` does not start it. With the API running:

```sh
cd apps/mobile
EXPO_PUBLIC_API_URL=http://localhost:3000 pnpm start
```

Without that variable the app talks to the production API. The address depends
on where the app runs:

| Device | `EXPO_PUBLIC_API_URL` |
|---|---|
| iOS simulator | `http://localhost:3000` |
| Android emulator | `http://10.0.2.2:3000` |
| Physical phone, same network | `http://<your computer's IP>:3000` |

Camera, NFC, push notifications and Wallet need a development build, not Expo
Go. [`docs/mobile/dev-setup.md`](docs/mobile/dev-setup.md) covers that setup.

### If something fails

| Problem | Cause and solution |
|---|---|
| Every page of the web returns 404, or the log says `EMFILE` | Too many open files. Run `ulimit -n 65536` in that terminal and start again. |
| `apps/web/.next` takes many GB | The compiler's cache. Stop the web app and delete the folder; `WEB_DEV_DISK_CACHE=off pnpm dev` starts without it. |
| `pnpm infra:up` says a port is in use | Another service has 5433, 6379, 9000, 9001, 1025 or 8025. Stop it, or change the port in [`docker-compose.yml`](docker-compose.yml) and `apps/api/.env`. |
| The API cannot find a table or a column | A migration is missing. Run `pnpm migrate`. |
| The app on a phone cannot connect | `localhost` is the phone itself. Use your computer's IP. |

## Development

### Repository layout

```text
apps/api/          routes, domain rules, workers and SQL migrations
apps/web/          web app, public pages and venue screens
apps/mobile/       iOS and Android app, with the scanners
apps/render/       campaign images and videos
packages/shared/   what the API, web and mobile share
e2e/               browser and device tests
deploy/            Docker Compose runtime and operations guide
docs/              what the product must do and how the code does it, by topic
```

### Commands

```sh
pnpm dev                      # API on :3000 and web on :3001
pnpm dev:api                  # only the API
pnpm dev:web                  # only the web
pnpm build                    # build every workspace
pnpm typecheck                # API, web, mobile and render
pnpm lint                     # Biome and every repository check
pnpm lint:fix                 # format and fix what Biome can

pnpm migrate                  # apply pending migrations
pnpm schema:dump              # regenerate apps/api/db/schema.dbml
pnpm schema:check             # compare the database with that file

pnpm design-system            # list the interface documentation (web running)
pnpm design-system button     # print one entry

pnpm infra:down               # stop the local services
```

`pnpm lint` runs all the `check:*` scripts in [`package.json`](package.json).
Each one can also run alone, for example `pnpm check:copy`.

### Tests

```sh
pnpm --filter @hackos/api test                             # API, needs pnpm infra:up
pnpm --filter @hackos/api test:serial test/<file>.test.ts  # one API file
pnpm --filter @hackos/web test
pnpm --filter @hackos/mobile test
pnpm --filter @hackos/shared test
pnpm --filter @hackos/render test
pnpm test:ui:install                                       # browsers, only once
pnpm test:ui:browser                                       # Playwright
pnpm test:ui:native                                        # Detox, on a simulator or device
```

API tests use real Postgres, Valkey, MinIO and Mailpit, with separate databases
for the tests. [`docs/testing/README.md`](docs/testing/README.md) describes every suite, and
[`docs/operations/big-event-readiness.md`](docs/operations/big-event-readiness.md) the load tests.

### Contributing

1. Read [`AGENTS.md`](AGENTS.md). It says what to read for each area, for people
   and coding agents alike. [`CLAUDE.md`](CLAUDE.md) has the conventions.
2. Branch from `staging` and open a draft pull request against it. `main` is
   production.
3. Name the user story (`H29`) or the issue (`#934`) in commits and pull
   requests.
4. Update the tests and the documentation in the same change. If a screen
   changes, add [screenshots](docs/testing/ui-testing.md#screenshots-on-ui-prs).
5. Mark the pull request as ready to run the full test suite.

A pre-commit hook formats the staged files and checks the copy. If the commit
has a migration, it also applies it to your local database, so `pnpm infra:up`
must be running.

## Deployment

hackOS runs with Docker Compose from images published on GitHub Packages for
ARM64 and x86-64.

| Branch | Environment | What happens after a merge |
|---|---|---|
| `staging` | Staging | The affected images are built and deployed |
| `main` | Production | The images are built and a release is published. The production host installs it within minutes |

Database migrations run before the new version starts, and a failed deployment
goes back to the previous one.

- [`deploy/README.md`](deploy/README.md): networking, secrets, releases
  and rollback.
- [`docs/operations/env-vars.md`](docs/operations/env-vars.md): every variable of
  each service.
- [`docs/mobile/release.md`](docs/mobile/release.md): building and publishing
  the mobile app.

## Documentation

Everything is in [`docs/`](docs/README.md), one folder per topic:

| Folder | What it answers |
|---|---|
| [`product`](docs/product/user-stories.md) | What hackOS must do: the user stories and the [rules that never break](docs/product/rules.md) |
| [`architecture.md`](docs/architecture.md) | How the whole system fits together, and why |
| [`features`](docs/README.md#features) | How each part of the product works: queues, projects, sponsors, notifications |
| [`api`](docs/api/README.md) | API modules, database, realtime, background work |
| [`web`](docs/README.md#web) and [`mobile`](docs/mobile/README.md) | How each app is built |
| [`design`](docs/design/README.md) | Interface rules. The components are in the [design system](https://os.hackudc.com/design-system) |
| [`operations`](docs/README.md#operations) | Environment variables, backups, alerts and capacity |
| [`testing`](docs/testing/README.md) | What is tested and how to run it |

The API documents its own routes at `/documentation`. If two documents
disagree, `docs/product` wins.

## Use it for your own event

One installation serves one hackathon, with a separate edition for each year. To
run it for another event:

1. Follow [`deploy/README.md`](deploy/README.md) to install it with your own
   domain, email server and secrets.
2. Replace the HackUDC and GPUL names, logos and drawings.
   [`BRANDING.md`](BRANDING.md) lists where each one is.
3. To publish the mobile app, use your own Apple and Google accounts and
   identifiers.
4. Follow the terms of the license below. The AGPL requires you to offer the
   source code of your version to the people who use it.

## License

The source code is available under [AGPL-3.0-only](LICENSE.md).

The license does not cover the HackUDC and GPUL brand and artwork: the names,
the logos, the hexagon mark, the mascots and the illustrations, including the
images in this README. They belong to GPUL, all rights reserved, and other
events may not use them. See [`BRANDING.md`](BRANDING.md).
