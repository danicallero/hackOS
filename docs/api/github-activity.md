# GitHub activity (H18)

A project links one GitHub repository, private ones included, and the screens of the venue rank commits
and pull requests. Code: `apps/api/src/modules/github/`. It uses a GitHub App because it asks permission
for each repository and sends webhooks, without keeping a personal token.

## Setup

Create a GitHub App with:

| Setting | Value |
|---|---|
| Callback URL | `https://$API_DOMAIN/api/github/callback` |
| Request user authorization (OAuth) during installation | On |
| Redirect on update | On, so that saving its settings returns to hackOS |
| Webhook URL | `https://$API_DOMAIN/api/github/webhook` |
| Repository permissions | **Contents**, **Pull requests** and **Metadata**, all read |
| Events | **Push** and **Pull request** |

Then set the six `GITHUB_*` variables ([variables](../operations/env-vars.md)). Without them the link
button does not appear.

## Linking a repository

1. A member asks for the installation (`POST /api/me/projects/:id/github/install`) and gets the address of
   GitHub, with a signed `state` for them and that project that lasts 15 minutes.
2. GitHub returns to `/api/github/callback`. The API checks the `state` against the session and that the
   installation belongs to that GitHub account. **Nobody can link an installation that is not theirs.**
3. The member picks one of the repositories they shared. The last 300 commits and 300 pull requests are
   imported in the [background](./background-workers.md#jobs-that-a-request-starts).

- Only active members of the team link and unlink, and not while the project is submitted.
- A repository belongs to a single project. Linking fills the project's GitHub address if it was empty.
- Unlinking, uninstalling the App, or staff writing another address deletes the link and its activity. When
  the App is uninstalled a submitted project keeps its address, and a closed edition also its activity.
- Later commits come from the webhook, and the import only reads the default branch.
- **In the mobile app** GitHub opens in the system browser, which has no hackOS session. The callback sends
  it back to `hackos://github-callback` without using anything, and the app finishes with `POST
  /api/me/github/complete` under its own session.

## Linking an account

A person can link their GitHub account from the settings, the public profile or the onboarding, without
linking a repository. One each (`github_accounts`). It returns to the page it started from with
`?github=linked`, `cancelled` or `failed`. The account can be left out of the public profile without
unlinking it.

## What is stored and counted

The webhook checks the signature (`X-Hub-Signature-256`) over the body as it arrives, ignores repositories
that nobody linked and stores everything. The dates are applied when reading: only what happened during the
hacking counts, or during the event if that has no hours.

| Route | Gives |
|---|---|
| `GET /api/tv/github` | The ten people and ten teams with the most commits and pull requests, and up to eight challenges |
| `GET /api/tv/pulse` | Totals and 24 intervals for the charts. Only figures and times |
| `GET /api/projects/github-activity`, `/api/projects/:id/github-activity` | The same by team and by person, for `projects:read` |

- **Names.** The public ranking uses the name of whoever shares their public profile, with the surname only
  if they show it, and otherwise the GitHub username. A hidden surname never travels in the answer, and
  there are no photos. A change takes up to 30 seconds to reach the screens.
- A project in several challenges counts in each one. Mandatory and hidden challenges (H45) are left out.
- Test projects never appear.
- Lines are not counted, and empty or massive commits are not detected.
