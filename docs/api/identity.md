# API: identity

Accounts, sign-in, roles and invitations (modules `identity` and `account`, H1-H10). Part of the
[API reference](README.md). Who may do what is in [authorization](./access.md), and removing an account in
[account deletion](../features/account-deletion.md).

## Sign-in (H1-H3)

Better Auth serves `/api/auth/*`. Those routes are its own, so `route-policy.md` does not list them.

- **An unverified account can sign in**, to read and to prepare its application. What it cannot do yet is
  in [verified email](./access.md#verified-email-h1-h3).
- **Opening the verification link does not verify.** Mail scanners open links, so the link leads to a web
  page and its button sends the token to `POST /api/auth/verify-email/confirm`. The API refuses the direct
  `GET` and any other origin.
- That page keeps `Referrer-Policy: strict-origin`. The form needs to send its origin, and the token must
  not leave in the referrer.
- **Changing the password** checks the current one, closes every session and opens a new one for the
  browser that asked. Neither the password nor its hash reaches the audit trail.

`pnpm --filter @hackos/api test:browser:verify-email` tests the link in a browser. It needs both apps
running, `VERIFY_API_URL`, `VERIFY_WEB_URL` and a `TEST_DATABASE_URL` whose name ends in `_test`.

## Roles (H8)

- Roles have one global order, and each one allows, denies or inherits every capability.
- At least one active account always holds `ADMIN_ALL` (`access/role-authority.ts`).
- Nobody can give, take or edit a role above their own authority.
- **Find a default role by `seed_key`, never by its name**, because an admin can rename it.
  `pnpm check:retired-auth` rejects the name.
- By default there is one role for each area besides Organizer, and a lead holds everything its team does.

**Access to the event is not a capability.** Each role has an `event_access` switch, and one role with it
is enough. The view `user_event_access` computes it, and `hasEventAccess` in `/api/me` is what the clients
read. Tickets, Wallet passes, scanners and accreditation use the same view, so losing the last role with
access stops them all at once. The row in `tickets` stays.

`visibleRoleName` is the highest visible role, only to show it. Clients never decide anything with it.

## Invitations (H9, H10, H43)

| Kind | For | Notes |
|---|---|---|
| By email | One address | Expired, used and withdrawn ones stay in the list. A signed-in account can only use one sent to its own verified address |
| Reusable link | Staff, sponsors or participants | It can expire, have a limit of uses and give roles |

- A signed-in account uses either with `POST /api/invites/link-account`.
- Nobody sees the token or the link of an invitation with roles that they could not give themselves.
- Representatives have [their own links](../features/sponsors.md#representative-invitations-h8-h43).

## `GET /api/me`

Web and mobile start from this answer. It is read in one snapshot of the database, so it never mixes two
moments. Its fields are in `/documentation`; these have a rule behind them:

| Field | Rule |
|---|---|
| `eventTimezone` | Every date is shown and typed in this zone, never in the device's ([event time](../design/README.md#event-time)) |
| `dietaryLocked` | Once an application is accepted the person can still give a first answer about diet, and after that only staff change it (H7) |
| `pendingProfileTasks` | `dietary`: the person has access to the event and never answered. Saying "none" counts; an edit by staff does not. `meal_plan`: they represent a company and an open meal has no answer (#933) |

Name, surname and shirt size also lock when an application is accepted (`409 profile_locked`).

`GET/PATCH /api/me/ui-prefs` keeps preferences of the interface, such as the columns of a table, in one
JSON with a key for each view (H59). `PATCH` only changes the keys it carries.

## Meal plan (#933)

`/api/me/meal-plan`, and `/api/users/:id/meal-plan` for staff, answer several
[RSVPs](../features/catering-rsvp.md) at once.

- It offers the meals with an open RSVP that asks people like the caller. Participants do not use it.
- Each meal closes `mealPlanCutoffHours` before it starts, 24 by default.
- The person has to answer every open meal. Those that ended or were withdrawn meanwhile are ignored.
- Staff may correct only some of them (`meal-plans:manage`). It is audited, and the others stay
  unanswered.
