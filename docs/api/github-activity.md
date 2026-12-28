# GitHub activity

A project team can link one GitHub repository, private ones included, and the
event ranks commits and pull requests on the venue screens. Code lives in
`apps/api/src/modules/github/`; the participant UI is
`apps/web/src/components/projects/github-link.tsx` and the screen is
`apps/web/src/app/(public)/tv/github-view.tsx`.

## Why a GitHub App

The `gh` CLI runs on a person's machine, not on the server. A GitHub App gives a
web and mobile friendly consent step, per-repository access (private repos
included) and webhooks, without a personal token with account-wide scope.

## Setup

Create a GitHub App with: callback URL `https://$API_DOMAIN/api/github/callback`,
"Request user authorization (OAuth) during installation" enabled, webhook URL
`https://$API_DOMAIN/api/github/webhook`, repository permissions **Contents:
read**, **Pull requests: read**, **Metadata: read**, and events **Push**,
**Pull request**. Set the six `GITHUB_*` variables ([env-vars](../operations/env-vars.md)).
Without them the "Link GitHub repo" button is hidden.

## Linking flow

1. A member presses **Link GitHub repo** (`POST /api/me/projects/:id/github/install`),
   which returns the App installation URL with a signed 15-minute `state` bound
   to that member and project.
2. GitHub redirects to `GET /api/github/callback`. The API checks the state
   against the signed-in member and exchanges the OAuth `code` for a user
   access token. It uses that token to fetch the GitHub account and its
   accessible App installations concurrently. Both reads must succeed before
   linking, and the requested installation must belong to the resulting account
   (`github_user_installations`).
   Nobody can bind an installation id they do not control.
3. The project page lists the repositories the member shared with the App
   (`GET .../github/repos`) in a dropdown; choosing one calls `PUT .../github/repo`.
   A member whose account is already linked (see below) and who has the App
   installed gets the dropdown straight away, with no redirect; "Share more
   repositories" reopens the GitHub install page. A
   repository belongs to one project. The link fills the project's GitHub URL
   when empty (or replaces it when it was the previous link's address; unlinking
   clears it the same way) and is audited, and backfills up to 300 commits and 300 pull requests.
4. **Unlink** (`DELETE .../github`) removes the link and tracked activity.

The mobile app runs the same flow (H18): `POST .../github/install` with
`app: true` signs a state flagged for the app, GitHub opens in the system
browser (`WebBrowser.openAuthSessionAsync`), and `GET /api/github/callback`
redirects a flagged state to `hackos://github-callback` untouched, because the
browser has no hackOS session. The app then sends the `code`, `state` and
`installation_id` to `POST /api/me/github/complete`, which runs the same
verification under the app's own session; a state issued to another member is
400. When the App still has to be installed, the response carries the GitHub URL
to open again. The project editor (`project-github.tsx`) lists the shared
repositories, links and unlinks; the read view shows the repository link.

Only active team members can manage the link, and not while the project is
submitted (it is frozen until withdrawn or returned by staff, see
[projects](../features/projects.md)). Staff can type a repository URL in the staff project
view (`PATCH /api/repos/:id`); a URL different from the linked repository drops
the App link and its tracked activity. Opening the link flow without a repository
list uses account authorization, which always returns to the callback (GitHub
shows no redirect for an already-installed App). Enable **Redirect on update** in
the App so saving its settings also returns to hackOS. Uninstalling the App from GitHub
(`installation` → `deleted`) removes its links.

## Linking your account

**Settings → Profile → Account and security → Link GitHub** sends the member to
GitHub to authorize the App (`POST /api/me/github/authorize`, then the same
`/api/github/callback`, with a state that carries no project). The GitHub login
is stored in `github_accounts` (one GitHub account per member). The ranking
shows the member's hackOS name only while their public profile is on (see
[Ranking](#ranking)), and the GitHub username otherwise. Linking also works
for teammates who never link a repository. Add the callback URL to the App's
redirect URIs; it is the same one used for repository linking.

The authorize request names the page it starts from (`returnTo`: account
settings, public profile or onboarding), carried in the signed state. The
callback returns there with `?github=linked`, `cancelled` (declined on GitHub) or
`failed`. The public profile editor keeps unsaved edits in `sessionStorage`
across the round trip.

The linked account supplies the GitHub link in the public profile. Its
visibility can be changed in **My profile → Public profile → Links** without
unlinking the account.

## Staff view

Project staff (`projects:read`) see commits and pull requests per team as columns
of **Manage projects** (`GET /api/projects/github-activity`, optional
`limit`/`offset` return a page of teams plus `total`; `repoIds` restricts it to the projects on screen) and per person in
the staff project view (`GET /api/projects/:id/github-activity`), inside the same
activity window as the ranking, with a totals row. Authors with a linked hackOS
account show their name, others their GitHub login. The Judging view shows the
project's commits and pull requests to readers with `projects:read`
(`totals` in the same response). It lists every URL answer (GitHub, demo, URL
validated and video fields) once in a single row of links, and unfolded details
omit what the glance above already shows.

## Tracking

`POST /api/github/webhook` verifies the `X-Hub-Signature-256` HMAC over the raw
body, then records `push` commits (`github_commits`, unique per repo and SHA)
and `pull_request` state (`github_pull_requests`). Events for unlinked
repositories are ignored. Everything is stored; the window is applied when
reading.

## Ranking

`GET /api/tv/github` (public, `public-tv`, 15 s shared cache) returns the top 10
per person (GitHub login) and per team (project name) for commits, and for pull
requests opened with how many were merged. Only activity inside the hacking
window counts (`hacking_starts_at`/`hacking_ends_at`, else the event window).
Each project row also carries `series` (commits per hour for the last 12 hours,
oldest first) and `delta` (commits in the last hour minus the hour before),
which the stock-board view draws as a trend line and a change arrow. `challenges`
(up to 8, from `project_challenges`) carry their project count, commits and the
same `series` and `delta`; a project in several challenges counts in each, and mandatory challenges (the
ones for everyone) are left out of the ranking.
A person's `name` follows their public profile, by the same rule as the project
gallery (`src/lib/shared-identity.ts`): with the profile on, the first
name, plus the surname only if the profile shows the full one; otherwise the
GitHub username. A hidden name or surname never travels in the response, and the
ranking carries no photo. A profile change reaches an open screen within 30 s:
up to 15 s of shared cache plus up to 15 s until the screen asks again.
Every project and person row carries an `id`, because names are not unique.
Fixture projects are excluded. Select it on `/tv/control` as **GitHub activity**.

`GET /api/tv/pulse` (same access and cache) feeds the pulse view: `totals`
(commits, pull requests, merged, active teams), 24 equal `buckets` across the
window (the last 24 hours in hourly buckets when the window is open) and
`current`, the bucket containing now (null outside the window). Each bucket has
its commits, pull requests, merged pull requests (by `merged_at`) and distinct
active projects, which draw the mini charts under the live screen's figures.
When the window is open, totals cover everything in it and buckets only the last
24 hours. Totals and buckets include commits without a GitHub author, which the
per-person ranking cannot. The response carries counts and timestamps only.

Not covered: line counts, squashed-merge author attribution beyond GitHub's own
login, and anti-gaming checks for empty or bulk commits.
