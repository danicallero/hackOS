# Notifications & announcements

The `notifications` module (`apps/api/src/modules/notifications/`) covers two
related things: **announcements** (H50 — staff-authored content that can be
shown on screens, delivered as a notification, or both) and the generic
**notify/outbox/dispatch** pipeline every other module uses to send a
notification (H51 preferences, H52 email delivery, H53 audit).

## The announcement model

An announcement (`announcements` table) has three mostly-independent axes:

1. **Screen placement** — `screen_placement`: `none | embedded | fullscreen`.
   Governs whether/how it appears on the venue's TV walls
   (`docs/tv-screens.md`) via the anonymous public feed
   (`GET /api/announcements/public`, `listAnnouncementsPublic`). The feed never
   lists notify-only rows addressed to specific recipients or food intolerances.
2. **Delivery** — `notify_users`: whether it also fans out as a notification
   (inbox/email/push) to its resolved recipients.
3. **Targeting** — who a delivery reaches, when `notify_users` is true.

Web and mobile create with the notification on and do not save without a
destination (`announcementDestinationProblem` in
`packages/shared/src/announcement-form.ts`): a role or person target with
nothing selected counts as none, because the API reads it as everyone. The API
accepts an announcement with neither axis so published mobile builds keep
working; the list shows it as having no recipients.

These are set independently: a purely informational screen banner
(`notify_users = false`) needs no targeting at all; a pure notification
(`screen_placement = 'none'`) needs no screen config.

### The visibility window vs. the notify fire time

`publish_at`/`expires_at` is the **screen's** visibility window — when a
screen-placed item appears and disappears on its own, unattended (H50: "la
cena está lista" now, gone in 30 minutes). This window is unrelated to
delivery: it still governs `listAnnouncementsPublic` regardless of
`notify_users`.

A **notify-only** announcement (`screen_placement = 'none'` and
`notify_users = true`) has no such window — it fires once at `publish_at` (or
immediately if null) and that's it. `expires_at` is rejected for that specific
combination, both by a DB `CHECK` (`announcements_no_expiry_when_notify_only`)
and by Zod validation
(`schemas.ts`). A `screen_placement = 'none'` row that *isn't* a notification
(`notify_users = false`) can still carry an `expires_at` as an ordinary
content-feed window — the constraint only tightens the notify-only case.

When an announcement is **both** screen-placed and a notification, nothing
special happens: the window still governs the screen, and the notify fan-out
is a one-shot side effect of the row becoming visible for the first time —
`fanned_out_at` (set once, checked by `fanOutIfVisibleNow` and the
publisher's claim query) guarantees it never repeats, even though the row
stays on-screen for the rest of its window.

### Targeting

Delivery reaches one of three mutually exclusive targets, resolved by
`resolveRecipients` in `announcements-service.ts`:

- **Everyone** (default): no `roleIds`, no `intoleranceIds`, and no
  `announcement_recipients` rows.
- **Roles, optionally narrowed by food intolerances**: `roleIds` selects the
  current holders of one or more active H8 roles; `intoleranceIds` further
  narrows that set to people whose `users.food_intolerances` overlaps the
  selected dictionary IDs. Either filter can stand alone. Both are resolved in
  one query at fan-out time, so scheduled notices follow current role
  assignments and dietary declarations rather than a stale recipient snapshot.
  The role picker gets its minimal catalog from
  `GET /api/announcements/targeting-options`, scoped to
  `ANNOUNCEMENTS_MANAGE` rather than `PERMISSIONS_MANAGE`; intolerance choices
  come from the existing public food-intolerance dictionary.
- **Specific recipients**: an explicit list in the `announcement_recipients`
  join table (`announcement_id, user_id`). Rejected together with role/dietary filters
  (choose one), and rejected together with a non-`none` `screen_placement` —
  the TV wall is anonymous, so "screen-placed and only visible to some
  accounts" isn't a real state.

`PUT /api/announcements/:id` keeps the stored value of every field the request
leaves out; only creation fills in defaults. A value sent explicitly replaces
the stored one: `null` clears `publishAt` or `expiresAt`, and an empty list
clears an audience. The rules above are checked on the result, not only on the
fields sent.

`GET /api/announcements` (the admin list, newest first) returns every
announcement of the viewed edition; with `limit` (1..200) and `offset` it returns
one page plus `total`. The web reads it whole in pages of 200; published mobile
builds call it without parameters.

Picking specific recipients needs an account search: `GET
/api/announcements/recipient-candidates` (`listAnnouncementRecipientCandidates`)
is gated by `ANNOUNCEMENTS_MANAGE` alone, deliberately not the broader
`USERS_READ` — same reasoning and shape as schedule's own
`/api/schedule/owner-candidates` (H59). Don't point the recipient picker at
the generic `/api/users` (that one requires `USERS_READ`, a capability an
announcements manager may not hold).

### Channels

`channels` (`text[]`, values from `in_app | email | push`) is the
**candidate** set staff picks at creation time — not a bypass. Each
recipient's own H51 preferences still filter it further via
`resolveChannels()` in `service.ts`; a category can only bypass preferences
entirely by being `queue` (operational queue notifications, H51 — unrelated
to announcements). `channels` is stored as plain `text[]` rather than an
array of the `notification_channel` enum: node-postgres has no array parser
for custom enum OIDs out of the box (only `text[]` and other built-in array
types deserialize to a JS array automatically), so a `CHECK` constraint
(`announcements_channels_valid`) plus Zod enforce the allowed values instead.

## The generic notify pipeline (H51/H52/H53)

Any module can send a notification via:

```ts
import { notify } from "../notifications/service.js";
await notify(client, { userId, category: "application.decision", payload: {...} });
```

`notify()` expands the requested candidate channels through
`notification_preferences` (`resolveChannels`) and inserts one
`notification_outbox` row per resulting channel — it never sends anything
itself. Fan-out loops (queue calls, announcements, challenge alerts, activity
reminders) use `notifyMany(client, items)`: identical per-item semantics, but
every step (user `FOR SHARE` lock, fixture/actor scope, channel resolution,
inbox rendering, outbox insert) is one set-based query for the whole batch, so
cost no longer grows per recipient. `notify()` is `notifyMany` with one item.

Every notice that reaches an inbox or a phone has its own short text,
`push.<template>` in `packages/shared/locales/*/email.json`: `renderPushTemplate`
never falls back to the email, whose greeting and links have no place in a list, and
throws for a template without one. An inbox row stores that text when it is queued. An
acceptance uses `push.application.decision.accepted`, and a text with minutes has a
`_one` and an `_other` form. Rooms and challenges are named in each recipient's
language. `test/notifications/texts.test.ts` renders every short text in the three
languages with what its sender passes; a new template needs its row there. `GET /api/me/notifications`
adds who and what it is about when it is read (`inbox-context.ts`): `actor` from
`payload.actorId`, and `about`, the company of `payload.challengeId` or the activity
of a `schedule:<id>` category. Set `actorId` only when the text already names that
person. A closed account and a hidden company come back as null. The inboxes show
only the subject and the body of a payload, never its other keys.

### Where a notice leads (H50, H51)

`notificationDestination` (`packages/shared/src/notification-destinations.ts`) is the only
map from a notice to its page. The web inbox, the mobile inbox and the tap on a push all
read it, from the category, the template and the ids of the payload:

| Notice | Mobile | Web |
|---|---|---|
| Queue: get ready, called, enter, a judge's message | My queue | The project (`projectId`) |
| Queue staff: a team called or entering (push only) | The team (`entryId`, `roomId`) | |
| Activity reminder (`schedule:<id>`) | The activity | Timetable |
| Attendance reminder | The attendance page | Profile, attendance |
| Challenge alert | The challenge (`challengeId`) | The challenge |
| Project invitation | Invitations | My projects |
| Application | Read in the inbox | The application (`applicationId`) |
| Help desk | The request (`requestId`) | The request |
| Campaign that could not go out | Read in the inbox | The delivery (`campaignId`, `deliveryId`) |
| Announcement | Read in the inbox | Read in the inbox |

A sender puts the id beside `vars`. A new template needs a row in the table of
`notification-destinations.test.ts`, which fails until it says where the notice leads or
that it is read in the inbox.

### Delivery

These background workers do the actual work:

- `notifications-outbox` (`dispatcher.ts`, every 5s) drains queued/due
  outbox rows with `FOR UPDATE SKIP LOCKED`, dispatches per channel
  (`channels/{email,in-app,push}.ts`), and retries with exponential backoff.
  The row is leased for five minutes and sent with no transaction open
  ([background workers](background-workers.md#queue-structure-retries-concurrency--the-dead-letter-model)),
  so a slow provider blocks neither new notices for that person nor the database. A `queue` push or email whose turn has moved on is marked
  `superseded`; an email or push with an unknown template and no subject/body,
  or an address the relay rejects with 5xx, is parked as `failed` at once.
- `notifications-promotional` (`dispatcher.ts`, every 5s) does the same for
  `promotional` rows only, no faster than `CAMPAIGN_EMAIL_PER_MINUTE`. The first
  worker never reads those rows, so thousands of [campaign
  messages](./campaigns.md#sending-an-email) do not delay an account email (#1420).
- `notifications-email-tests` (`dispatcher.ts`, every 5s) does the same with the
  tests of campaign emails (category `campaign.test`), which `notifications-outbox`
  leaves alone (#1420).
- `announcements-publisher` (`announcements-publisher.ts`, every 15s) polls
  announcements whose visibility window just opened and haven't fanned out
  yet, and fans them out — the counterpart to the immediate fan-out that
  happens at create/update time when a row is already visible.

`OPTIONAL_CATEGORIES` (`packages/shared/src/notification-channels.ts`) is the one list
of what a person can switch off, with the channels each is sent through: both clients
draw their settings from it, and a shared test fails for a notice whose category is not
in it. `helpdesk` is in-app and push only. `campaigns` (a scheduled
[email](./campaigns.md#scheduling-an-email) or [post](./campaigns/social-posts.md#publication)
that could not go out) is offered only to whoever has `campaigns:send`, the only people it
is sent to. `queue` is the one mandatory category (H51). Turning
`queue.staff` on (preferences or onboarding) needs `queue:operate`,
`queue:admin` or `judge:panel`. Each push checks it again, so a choice made with a
role that is gone sends nothing: `queue:operate` and `queue:admin` hear about every
room, and `judge:panel` only about the rooms of the person's own company, the ones in
their queues (`staffNotices` in `queue/notify.ts`).

### Email is opt-in for queue, reminders and challenges (H51, H52)

`queue`, `schedule` (activity reminders) and `challenge` are high-volume, so
their email is off by default (`EMAIL_OPT_IN_CATEGORIES` in
`packages/shared/src/notification-channels.ts`, shared by the API and both
clients). `resolveChannels` applies one rule:

- **No mobile device** (no row in `push_tokens`): email is on, because it is the
  only way to reach the person outside the web app. A token belongs to the
  session that registered it (`push_tokens.session_id`, set by
  `POST /api/me/push-tokens`) and is deleted with it: sign-out, revoking it in
  the devices panel, opening the app on an expired session (Better Auth deletes
  it) or the daily `expired-sessions-purger`, which removes sessions seven days
  after they expired. An install whose session expired on its own keeps
  receiving push until one of those happens. Tokens from before sessions were
  recorded have no session and stay until the app registers again.
- **A device is registered**: push replaces it; email is sent only if the person
  chose it (explicit `notification_preferences` row).
- **`queue` always reaches someone**: in-app and push cannot be switched off,
  and without a device its email cannot be switched off either. With a device
  the person may still add email. `PUT /api/me/notification-preferences`
  accepts only the email channel for `queue`.

Signing out of the mobile app removes its token
(`POST /api/me/push-tokens/unregister`), so notices fall back to email; a
`DeviceNotRegistered` receipt does the same for uninstalled apps (see the
delayed receipt check below).

### Promotional email needs consent (H51, #1420)

`promotional` (`PROMOTIONAL_CATEGORY`) is email from the organizers about news and
other activities. It is **off until the person turns it on**, at sign-up or in their
settings: the privacy policy says permission for optional communications is
requested separately and that accepting the terms is not blanket consent. The
box of the sign-up form starts empty and is not required, and leaving it empty
records nothing. A missing row therefore means no. It has no other channel, `notify()`
sends nothing else for it, and it never touches operational email, whose content
stays the same and carries no unsubscribe control.

The choice is a `notification_preferences` row like any other, plus the evidence a
check constraint requires for this category: `decided_at`, `decided_via`
(`settings`, `sign_up`, `email_link`, `one_click`, `complaint`) and `consented_at`,
the last time the person gave consent. Each change is audited as
`promotional_mail.allowed` or `promotional_mail.stopped` on the person's account
([audit trail](./audit-trail.md)); repeating a choice records nothing,
except a complaint after unsubscribing. The
first-run prompt refuses the category.

The box of the sign-up form is not consent yet, because anyone can type an
address: it stays in `users.promotional_mail_asked_at` until the address is
verified, and only then becomes the choice, with that date and `sign_up`. Another
sign-up with the same unverified address and an empty box takes it back; a box
marked later never adds it. A choice made in the settings before verifying stands.

Like other preferences, it belongs to the account and not to an edition.

- **Who can get it now:** `promotionalMailRecipients(db, userIds)` in
  `promotional-consent.ts`: active account, verified address that has not failed, consent on record.
  `promotionalConsentSql()` is the consent part alone, for a query over `users`:
  [campaigns](./campaigns.md#consent-h51) use it when they freeze their recipients
  and again before each message leaves.
- **Unsubscribe link:** `signUnsubscribeToken(userId)` and
  `unsubscribePageUrl(token)` in `unsubscribe-link.ts`. The token is the account
  id signed with a key derived for this purpose, so it holds no address and works
  for nothing else. It does not expire; changing `BETTER_AUTH_SECRET` breaks the
  links already sent. `/unsubscribe` works signed out and asks for confirmation,
  because link scanners open every URL in an email.
- **One click (RFC 8058):** `promotionalMailHeaders(userId)` returns
  `List-Unsubscribe` and `List-Unsubscribe-Post`. Mail apps send that `POST` to
  `/api/unsubscribe/:token`; a `GET` only redirects to the page. Mail apps honor
  the headers only when the DKIM signature covers them. hackOS writes them
  (`MailMessage.headers`) and does not sign: the relay has to include both names
  in the signed headers (`h=`). See [email-ses.md](./email-ses.md#7-comprobar-antes-de-abrir).
- **Undo:** for an hour, the link restores consent that a link withdrew. It never
  grants consent the person had not given, because an email can
  be forwarded.
- **Spam complaint:** when the mail service reports that the person marked a
  campaign email as spam, `stopPromotionalMail` takes the consent back. It is
  audited as done by the system, the link cannot undo it, and the person can
  turn it on again in their settings. If they had already unsubscribed, the
  origin becomes `complaint`, so the link cannot undo that either.
- **An address that does not work:** a permanent bounce of a campaign email sets
  `address_failed_at` through `stopMailToAddress`, for every account with that
  address that has made this choice. The consent stays, but no promotional email goes
  there. A trigger clears it when the account changes to another address, so any
  way of changing it counts. Audited as `promotional_mail.address_failed`. Both
  come from [campaign results](./campaigns.md#what-the-mail-service-reports) and
  never touch account or event email.

The answers never tell whether an account exists. Limits:
[rate limiting](./rate-limiting.md).

### First-run onboarding (H51)

People with event access are asked once which of those three categories they
also want by email. `GET /api/me` carries `notificationOnboardingRequired`
(`users.notification_onboarded_at IS NULL` and event access); web shows a
dialog after the profile prompt and mobile a screen (`/notification-onboarding`, only when the onboarding journey, which asks the same, cannot be read),
never over a scanner. Nothing is pre-selected: the switches show how
things are today (email on without a device, locked on for queue calls). Saving
calls `POST /api/me/notification-preferences/onboarding`, which stores only the
choices that differ from the default and stamps the account, so no other device
asks again. Closing the prompt defers it until the next session.

Application re-accepts (`POST /api/responses/:responseId/re-accept`, H14/H15)
use this same pipeline with category `application` and the candidate channels
`in_app`, `email`, and `push`. The user's preferences still filter those
optional channels. The payload is the `application.decision` template and the
acceptance email contains the fresh confirm/decline links for the new token.
The route accepts `Idempotency-Key`, so a client retry replays the state change
without creating another set of notification rows. Batch re-accept uses the
same contract for the whole request.

A push's `data` holds its category, its template and the ids that `notificationIds`
(`packages/shared/src/notification-destinations.ts`) reads from the payload, never its
`vars`: the data goes through Expo, Apple and Google, and an acceptance's vars hold the
links that confirm or give up a spot. A new destination adds its id to that list.

A push shows at most 120 characters of the title and 400 of the text, cut at a word
(`channels/push.ts`): Expo refuses one over 4 KB, and an announcement can be longer. The
inbox and the email keep all of it.

Push batches are sent to every current token for the user. A batch is marked
`sent` when at least one Expo ticket succeeds; that only means Expo accepted
the message, not that FCM/APNs delivered it to the device. A batch with no
accepted ticket and at least one error or missing ticket is retried. The ids of
accepted tickets go to a delayed `push-receipts` job (`channels/push-receipts.ts`,
15 minutes, three attempts), whatever the logging flags say. A
`DeviceNotRegistered` ticket or receipt removes that token from `push_tokens`;
a token registered again after the send is kept.

When ticket logging is enabled, every provider ticket and available receipt is
logged by the worker with its status, ticket ID, category, and platform. In
this redacted mode, token values and notification content are never logged.
This avoids retrying a push to a device that already received it, while still
showing partial failures in the worker log.

Ticket logging is disabled by default. Set `LOG_EXPO_PUSH_TICKETS=true` on the
API in inline-worker mode and on the worker in production when investigating
delivery; restart the relevant process after changing it. The log includes only
redacted provider metadata, so notification tokens and message content remain
out of logs. Receipt errors such as FCM credential failures are included.

Push-token registration logging is separately disabled by default. Set
`LOG_EXPO_PUSH_TOKENS=true` on the API to log successful registrations with the
user ID, platform, and a short token suffix hint. The full token is never
logged.

For a deliberately unsafe, full-debug trace, set
`LOG_EXPO_PUSH_UNSAFE_DEBUG=true` on the API in inline-worker mode and on the
worker in production. This logs the complete device token, message payload,
Expo request/response, receipt response, user ID, and ticket details. It is
disabled by default and should be turned off immediately after debugging,
followed by a process restart.

## Automatic translation (optional)

`translations` (`title`/`body` per `es | gl | en`) can be filled by hand or
through the shared review dialog, which translates the blank languages and
applies only what staff approve: [Translations](./translations.md).
Saving only requires one complete language; when the other languages are blank,
that language becomes the canonical fallback and is delivered to recipients
whose language has no translation. Partial language entries still need both
title and body before saving.

`/api/announcements/translate` and `/api/schedule/translate`, with their
`translate-availability` reads, stay for released app versions.

### Schedule item translation (H50 extension)

Schedule items (`logistics/schedule.ts`) get the same treatment, but with the
challenges (H44) per-field `_i18n` jsonb-column convention instead of
announcements' single blob: `schedule.title_i18n` / `schedule.description_i18n`,
keyed by locale, so a title and description can be filled independently. The
location follows [translations.md § Places](./translations.md#places) instead.
`schedule.primary_language` records which language `title`/`description` were
authored in — the canonical columns are that language's mirror, not a fixed
English lock. **There's no language picker in either client**: the main
Title/Description field always resolves into the *viewer's own* account
language, not a fixed "primary" — editing an item authored in another
language shows/edits that viewer's translation (blank if none exists yet),
never a foreign-language value under a mismatched label
(`scheduleItemToForm`/`scheduleItemToTranslations` on both frontends).

Both forms and every other client screen send `titleLanguage` with a title: the
language it was written in, which the API stores as it comes
([translations.md § The language of a text](./translations.md#the-language-of-a-text)).
`editScheduleTexts` (`apps/api/src/modules/logistics/schedule-language.ts`) makes
that language the item's `primary_language` when the title is new and keeps the
previous text as a translation, mirrored onto the linked `activities` row. A title
that was already stored moves nothing, and neither does a partial patch without
one (reschedule, recipient toggle, drag to another day). Released apps send no
language, so their account's is assumed (`getUserLanguage`); for that reason
schedule texts ask the provider to detect what was really typed (`detectSource`).

Nothing is translated when an item is created: a new entry waits on the
Translations page, or in its form, until someone approves its translations.
`PUT /api/schedule/:id/translations` (`saveScheduleTranslations`) persists
whatever it is given and mirrors the result onto the item's linked
`activities` row (`name_i18n`/`description_i18n`) — the same mirroring
`updateScheduleItem` already does for the canonical title/description, so the
H25/H26 scanner station and activity tracker see translated labels too.

Every schedule read (`listSchedule`, `listScheduleForAudiences`) returns
`primaryLanguage` + `titleI18n`/`descriptionI18n` so every viewer — not just
an editor — can resolve their own display text: preferred language, else
English, else `primaryLanguage`'s canonical text. `resolveScheduleText`
(`apps/web/src/lib/logistics.ts`, `apps/mobile/lib/schedule.ts`) implements
that fallback client-side; every viewer-facing schedule read (web
`/timetable`, the TV display; mobile's Schedule tab and detail
screen) resolves through it before handing items to their renderers, so those
renderers keep reading plain `item.title`/`item.description` unchanged.
Both schedule forms open on the viewer's account language and switch with the
writing-language menu, whose translate action opens the review dialog. Texts are
staged in the form. An edit saves every language in one `PATCH`; a new item saves
its translations right after it is created.

The mobile activity scanner (`components/activity-scanner-screen.tsx`)
doesn't read `scannableActivities()` — it reads
`ScannerActivity` from the offline SQLite sync snapshot
(`scanner-sync.ts`/`scannerSnapshot()`), a separate pipeline built for
disconnected operation. That snapshot carries the same three fields
(`primaryLanguage`/`nameI18n`/`descriptionI18n`, mirrored from the linked
schedule item same as everywhere else) so those screens show translated
activity names too. On the wire this is JSON like anywhere else; on-device
the roster lives in encrypted SQLite (`scanner-db.native.ts`), where the two
jsonb maps are stored as `TEXT` columns (`JSON.stringify`/`JSON.parse` at the
read/write boundary — SQLite has no native map type) — `addScannerActivityI18nColumns`
widens a pre-existing `scanner_activities` table with `ALTER TABLE` the first
time a device that synced before this change reopens its roster db (the table
is otherwise `CREATE TABLE IF NOT EXISTS`, a no-op against an already-existing
table, and rows are always replace-all on every sync, but the *schema* itself
only ever gets created once). Both screens resolve the viewer's display text
through `resolveActivityText` (`lib/scanner-types.ts`, mirroring
`resolveScheduleText`'s fallback: preferred language, else English, else
`primaryLanguage`'s canonical `name`) before rendering.

## Web participant UI

The inbox is one list with an "Unread only" toggle carrying the unread count
(`/inbox?view=unread`). It sits under Home's views, so it is not a second tab
row. A message opened or marked while the toggle is on stays until the toggle or
page changes; delete removes it. It renders messages as open rows separated by hairlines. Subjects lead each row,
timestamps sit beside them on desktop and below on narrow screens, and previews
stay muted. A dot after the subject and its weight distinguish unread messages.
Pressing a row marks it read and opens the page it is about, with an arrow to the right and
its whole text in view; a message that is read here opens in place, with an arrow down. The
row's menu marks it read or unread and deletes it, with confirmation (`message-row.tsx`).
Preferences live on
`/inbox/preferences`, behind the inbox's gear; they use one row per category with
a checkbox menu for the existing in-app, email and push channels. Queue calls
remain read-only and always enabled (H51): their row shows "always on" beside
the label and a lock in the same trailing gutter the menu rows use for their
caret, so values align down the column. Promotional email is a separate section
with one switch. Activity and kind reminders share a
separate open section. Its Add reminder action discloses searchable
activity and activity-kind comboboxes in the section; selecting an option
subscribes immediately on the existing default channels and leaves them open for
the next one. Active
reminders retain their queued removal and retry flow.

## Web admin UI

`apps/web/src/app/(app)/announcements/` — a list page
(`page.tsx`) that opens `AnnouncementFormModal`
(`announcement-form.tsx`) for both create and edit, mirroring the schedule
module's modal pattern (progressive sections, a 3-way targeting selector for
everyone, role/dietary filters, or specific people so exclusivity is visible
in the UI, channel checkboxes, and a publication
section whose fields change shape depending on `screenPlacement`/targeting
mode). There are no dedicated `/announcements/new` or `/announcements/[id]`
routes. People with `notifications:send` also get a **Send email** action that
posts to `POST /api/notifications/test-email`: one branded notice from the
notifications sender to any address, sent straight through the relay (not the
outbox) so a relay failure is visible, and audited without the body.

## Mobile admin UI

Reached from Others → Notification settings
(`apps/mobile/app/others/notification-settings/index.tsx`): holding
`ANNOUNCEMENTS_MANAGE` adds a third "Manage" segment next to
Messages/Preferences, with a header Add button and
`ManageAnnouncementsView` (`apps/mobile/components/announcement-manage-view.tsx`) — a
swipeable list (`ScheduleSwipeRow`, reused from the Schedule tab) whose
edit/Add actions open `AnnouncementFormModal`
(`components/announcement-form-modal.tsx`), which mirrors the web admin
form field-for-field, same as `ScheduleFormModal` does for schedule items.
`lib/announcements-admin.ts` holds the admin API client, including
`fetchAnnouncementRecipientCandidates` against the `ANNOUNCEMENTS_MANAGE`-scoped
candidates endpoint above. Its translate action opens the shared
`TranslationReviewSheet`, which also opens before saving when a language is
missing ([Translations](./translations.md#where-it-appears)). Each language's Title
field has `returnKeyType="next"` chained to its own Message field
(`bodyRefs`) — a multiline field's own return key inserts a newline instead,
so the chain stops there rather than trying to jump languages.

## Transactional email theme (H7, H52)

Every email uses the common wrapper in `notifications/templates.ts`, built
from the [brand rulebook](https://hackudc.com/en/brand/): one flat surface per
color scheme and no cards, bands, shadows or gradients. Email clients need
inline, resolved colors rather than CSS variables.

- **Light:** cream `#FAFAFA` page, ink `#030846` text, a single left-aligned
  column (520px) with the navy logo on top, a hairline (ink 12%) above the
  footer and soft navy `#484C78` for secondary text.
- **Dark:** neutral near-black `#0E0F11`, cream text and logo. Not navy: a full
  navy canvas was heavy to read. The action inverts to a cream button.
- **Actions:** ink button with cream text (the brand's primary action), 8px
  radius. Red is not used for actions. The decline action in acceptance and
  confirmation-reminder emails uses a secondary outlined button, with a
  transparent background in both themes.
- **Codes:** a line that is only 4–8 digits (the account-removal PIN) renders as
  a framed monospace code instead of a sentence.

The logo is the navy mark in light mail and the cream mark in dark mail, swapped
with `prefers-color-scheme` and Outlook.com's `data-ogsc` attribute. The red
mark is never used. A client that darkens the page without telling the email
(for example Gmail's app) keeps the navy mark. The vectors and 720px-wide
transparent PNG exports are hosted under
`public/email/hackudc-2027{-navy,-dark}.{svg,png}`; `hackudc-2027.png` (red)
and `brand-mark.png` stay available for images in already-sent messages. The
footer retains hackOS as the sending platform.

Body text uses an Inter/system sans stack; 28px regular Arvo headings load
from the web's existing font asset and fall back to Georgia. Clients that block
webfonts retain readable system typography. Narrow layouts reduce padding and
expand action links, including long verification labels. The document language
and automated-message footer follow the recipient's es/gl/en language. The
footer warns recipients to ignore unexpected messages and avoid following
links, says the message is automated, and links to the contact address: the
configured `MAIL_REPLY_TO` (the same address as the `Reply-To` header), falling
back to `hackudc@gpul.org` when it is unset. This footer also appears in the outgoing
plain-text MIME part; inbox and push message bodies retain just the message.
Subject, preheader, escaping and action URLs are preserved.
These are transactional messages: campaign tracking and unsubscribe controls
from marketing templates do not belong in this shared wrapper.

`apps/api/test/notifications/transactional-mail.test.ts` records the wrapper
around two notices in the three languages byte for byte. After an intended theme
change, update the record in the same commit:
`pnpm --filter @hackos/api exec vitest run test/notifications/transactional-mail.test.ts --update=all`.

### Rich body for campaign mail (H52, #1420)

`renderRichEmail({ subject, preheader, body }, language)` in
`notifications/rich-email.ts` returns the same `{ subject, html, text }` as a
template, inside the same wrapper. Only [campaign emails](./campaigns.md#sending-an-email)
and their [tests](./campaigns.md#test-send) use it: their outbox rows (`campaign.email`, `campaign.test`) name the send or the delivery instead of a template of
`email.json`, the campaigns module registers who makes them with `registerEmailSender`
(`email-senders.ts`), and `sendRenderedEmail` in `channels/email.ts` sends the result from the notices
sender. Two optional parts belong
to one person: `greeting`, a line before the body, and `unsubscribeUrl`, a link in
the footer that only promotional mail may have (H51).

`body` is an `EmailDocument` (`packages/shared/src/email-document.ts`): blocks
with meaning and no HTML, classes or styles. The renderer validates it again and
throws when it is not valid, wherever it was stored.

| Block | Fields |
|---|---|
| `paragraph` | `content` |
| `heading` | `level` 2 or 3, `content`. The subject is the only first-level heading |
| `list` | `ordered`, `items`; an item has `content` and optional nested `lists`, three levels in all |
| `image` | `src`, `alt` (required, not blank), optional `width` up to the 520px column |
| `button` | `label`, `href`; looks like the button of transactional mail |

`content` is a sequence of `text` (with `bold` and `italic`), `link` and `break`.
Text holds no line breaks, tabs or other control characters.

- **Addresses:** absolute `http`, `https` or `mailto` to one address for links and
  buttons, `http` or `https` for images. Addresses with credentials, spaces or
  invisible characters are refused. The schema does not check where an image is
  hosted; whoever stores the document does.
- **Limits:** `EMAIL_DOCUMENT_LIMITS`. The whole document is at most 40,000
  characters as JSON, because Gmail cuts messages over about 102 KB of HTML.
- **Dark mode:** the wrapper's existing rules cover text, links and buttons. The
  renderer adds no other color, so it needs no rule of its own.
- **Plain text:** links as `label (address)`, buttons as `label: address`, images
  as `[alternative text]`, lists with their markers and indentation.

### Markdown and HTML for campaign mail (H52, #1420)

`parseEmailContent(source, "markdown" | "html")` in
`notifications/email-content/` turns what an organizer wrote into the
`EmailDocument` above, and returns `{ document, warnings }`.
[Campaign emails](./campaigns.md#email-content) use it, with a third argument that
turns what the source calls an image into its address, or refuses it. It runs in the API, which stores and renders the content and cannot trust a
document built by a browser. The limits and warning codes are in
`packages/shared/src/email-content.ts`, for the editor.

Markdown becomes HTML first, so both follow the same rules and the HTML allowed
inside Markdown gets no special path. The document is then built again from
nothing: only text and the attributes read by name (`href`, `src`, `alt`,
`width`) can reach it.

| Written as | Becomes |
|---|---|
| `#`, `##`, `h1`, `h2` | heading 2 |
| `###` and deeper, `h3` to `h6` | heading 3 |
| `**`, `strong`, `b`; `*`, `em`, `i` | bold; italic |
| a link alone in its paragraph (Markdown or `<p>`) | button, as in the text templates; a visible address stays a link |
| an image inside a paragraph | its own block, between the two halves of the text |
| a line break in Markdown | a line break, as in the rest of hackOS |
| a table | one line per row, cells joined with a vertical bar |

- **Warnings:** each thing the email does not keep is reported as
  `{ code, detail?, count }`, once per code and detail. `detail` comes from the
  source: show it as text, never as HTML. After 50 entries the rest are counted
  by code only.
- **Text is kept** when only its element is unsupported (quotes, underline,
  forms, unknown tags). Scripts, styles, frames, SVG, media and form fields go
  with everything inside them.
- **Refusals:** 400 with `email_content_empty`, `email_content_too_long` or
  `email_content_too_complex` in `details.code`. The content is never cut to fit.
- **Limits:** 20,000 characters of Markdown or 100,000 of HTML, 100 levels and
  5,000 elements, and then the limits of the document.
- **Not read:** CSS, except `font-weight` and `font-style` on `span` and the bold
  and italic tags, which is how Google Docs copies them. Text hidden by a style
  arrives visible. Any `style` gives an `attribute_removed` warning.

Account-setup emails (H9/H10) identify the staff member sending or resending
access and the configured event. They explain how to complete account creation
without mentioning passwords, list the explicitly assigned roles (singular or
plural), and name the linked company for sponsors. Context is captured when
queued, using current active roles; the account claim remains the authority for
actual grants. The participant label alone does not promise form access.
Older queued invitations fall back to the localized organizers label and event
fallback without unresolved placeholders. All three languages share this copy.

### Message voice and admission decisions (H7, H14, H15, H52)

`eventName` identifies the configured event; `applicationName` identifies the
application form. The applications service supplies both independently for
acceptance and rejection. If no event name is configured, it uses the same
organization-name fallback as Wallet (`APPLE_PASS_ORGANIZATION`). Older queued
payloads without `eventName` also use that fallback rather than leaking an
unresolved placeholder.

Participant emails use a warm, direct voice. Rejection thanks the applicant,
acknowledges disappointment and welcomes interest in future editions without
inventing a reason, waiting list or promise of a place. When the reviewer
recorded a rejection reason (`application_responses.rejection_reason`, H14),
the `rejectionDetails` variable inserts it as a "Reason" line; it is empty
otherwise and for payloads queued before the field existed. Acceptance states
the decision and pending confirmation directly, with the recipient, application
and event names supplied as variables. Its heading names
confirmation. Confirmation reminders state the pending action and exact expiry,
without promotional welcomes or “last chance” subjects. Verification and draft
reminder subjects likewise describe the pending task. The pre-event reminder
subject identifies the ticket and retains the QR and official Wallet artwork.
These content changes reduce promotional wording; they do not guarantee a Gmail
category or replace SPF/DKIM/DMARC and sender reputation checks. Both acceptance
and confirmation reminders explain how to decline and the automatic release at
the deadline. Operational queue alerts and security instructions remain precise.

A reject-and-return (H14: an internal rejection marked to return the response
as a draft when sent) uses `application.returned` instead: the outcome, the
same optional `rejectionDetails` reason line, that the draft can be resubmitted
even after the deadline, and an `applicationUrl` link to it. Like the decision,
it leaves from the transactional sender ([email-ses](email-ses.md)).

A duplicate-application merge proposal (H13) emails each owner
`application.duplicate`: the recipient's address, the other one masked, and a
`mergeUrl` to review the merged application. When one application is already
accepted, `application.duplicate_removal` asks instead whether to delete the
other account (`keptEmail`, `removedEmail`, masked unless the recipient's own,
and the same `mergeUrl`); with both accepted and the same DNI,
`application.duplicate_choice` asks which account to keep. Also transactional
([duplicate-applications](duplicate-applications.md)).

`application.decision` stays the outbox template name; the renderer selects
complete `accepted`/`rejected` subject/body variants in es/gl/en from the internal
decision variable, so raw status keys never appear in participant messages.
This also applies to existing queued decisions. Confirmation details and the
exact token expiry are localized when the applications service creates the
payload. The deadline includes day, month,
year, time and zone in the configured event timezone (UTC if unset), rather
than a relative duration that would become stale during delivery. Expiry and
zone are retained in the payload for traceability; existing queued acceptance
details retain their stored text.

Emails put the outcome first, then required actions/deadlines, then security
notes or a courteous sign-off. Authentication mail omits the repeated spam
advice. Admission rejection leads with a considerate, unambiguous outcome and
closes with thanks and an invitation to future editions. Email correspondence
uses edition red as a brand/action accent in both themes, not as a status color;
this is deliberately separate from the web's ink/blue primary control pairing.

### Lifecycle reminders (H1, H12, H52)

Two independent series nudge people who stalled, at most three emails each, five
days apart, run by the `lifecycle-reminders` worker (`reminders/lifecycle-reminders.ts`).
Each email is the next level of its template (`…1` first, `…2` firmer, `…3` says
it is the last); the counter and `*_reminded_at` columns (migration `0609`) make
a tick that overlaps another, or a failed one, send nothing twice.

| Series | Who | First email | Template | Contents |
| --- | --- | --- | --- | --- |
| Unverified account | `email_verified = false`, active, not a test account | 5 days after sign-up | `auth.verifyReminder1-3` | fresh verification link (3 days) and the "I didn't create this account" link |
| Draft application | verified account, `status = 'draft'`, still submittable (window open, or returned with resubmit allowed) | 5 days after the last edit | `application.draftReminder1-3` | link to the draft |

An unverified account only receives the first series. Returning a response to
draft resets its counter.

**Spot confirmation (H15).** An accepted applicant who has not confirmed gets
up to three emails, from the `applications-expirer` sweep
(`applications/confirmation-reminders.ts`), when the time left reaches half the
confirmation window, 48 hours and 24 hours. The 24-hour one is
`application.confirmationLastChance`; the others are
`application.confirmationReminder`. Each carries the deadline and the
confirm/decline links (the live token, else the application page). A threshold
at or within 12 hours of the previous one is dropped, so a short window gets
fewer emails (72 h: 36 h and 24 h; 48 h: 24 h). A sweep that fell behind sends
only the latest threshold reached. `confirmation_reminder_level` counts what
was sent for the decision stamped in `confirmation_reminder_basis` (migration
`0207`); a resent or re-accepted decision has a new `decision_sent_at`, which
restarts the series. Like the decision, these leave from the transactional
sender ([email-ses](email-ses.md)).

**"I didn't create this account"** (`/delete-account?token=…`,
`GET/POST /api/unverified-account-removal`): the single-use token (30 days,
`email_verification_tokens.type = 'unverified_account_removal'`) identifies the
account. Deleting needs no emailed PIN, but the account's password when it has
one (10 attempts/hour); an account without a password is deleted after the
page's confirmation. Once the email is verified the link answers
`account_already_verified` and the regular PIN flow applies.

### Automatic reminder settings (H45, H51)

The schedule-item reminder job is an event-level automation: Event settings →
Notifications (`/settings/event?tab=notifications`) holds every automatic
message: these reminders and the Live Activities (`event:manage`) and the judging
alerts (`queue:admin`: pre-call and called-too-long minutes, H34, H38). Each part
keeps its own endpoint; one Save writes the edited ones, and a part that fails
stays unsaved. Reminders have the
on/off switch (`schedule_reminders_enabled`, default on) and the lead time
("Remind before start", 1–1440 minutes, default 15). Both live in the
singleton `notification_automation_settings` (migration `0607`), where the lead
is a nullable override of the built-in default (R018: a value equal to the
default is stored as NULL, and "Default (15 min)" resets it).
`GET`/`PUT /api/notifications/automation` read and save them in one audited
transaction (`notification_automation_settings`, H53); the save queues an
early job run. While off, the job claims nothing, so no `reminded_at` is
recorded and turning it back on reminds items that are still upcoming. People's
own opt-ins and channels (`notification_preferences`) are unchanged. Other
automatic notifications are already event-configurable elsewhere: the queue
pre-call ETA (the judging alerts above), the meal-plan lock hours and the
scheduled entrance reminder (Event settings). Live Activity timings are in
Event settings → Live Activities ([live-activities.md](./live-activities.md)).

### Device-local activity reminders (H51, H59)

Phones schedule the activity reminders themselves, so they fire on time even
offline and the server does not fan out a push per person. The server push
stays as the fallback.

- **Phone** (`apps/mobile/lib/local-reminders.ts`, driven by
  `use-local-reminders.ts` from the root layout): reads the public schedule,
  the person's opt-ins (`GET /api/me/notification-preferences`; an item row
  beats its kind row, as in the job) and the event's switch and lead
  (`GET /api/me/reminder-settings`, readable by any signed-in account), then
  replaces its pending local notifications (identifier
  `local-reminder:<id>`, `data.category = schedule:<id>`) with one per
  subscribed upcoming item at start minus the lead. Only the 50 soonest are
  kept (iOS holds 64 pending locals); items whose fire time is already past or
  within seconds are left to the server push. Offline reads change nothing, so
  existing reminders keep firing. It resyncs on start, foreground, a
  `public-content` signal (schedule or automation edits), the personal
  `user.notification_preferences.changed` event (a preference saved on the web
  or another device) and its own preference changes. Sign-out and a denied
  permission clear every local reminder.
- **Report**: after scheduling, `PUT /api/me/local-reminders` stores on the
  device's `push_tokens` row the covered `{id, startsAtMs}` pairs, the lead and
  the sync time (migration `0706`).
- **Server reminders** (`schedule-reminders.ts`) go out only once the item is
  published (`publish_at`), only to people the schedule feed would show it to
  (shared audience, or `schedule:read` / `schedule:manage`), with title, weekday
  and labels in each recipient's language. Both say "Starts Saturday at 21:00, Hall":
  `push.schedule.reminder` and the app's `localReminderBody` keep the same words.
- **Server fallback** (`schedule-reminders.ts`): the job drops only the `push`
  channel for a user whose every registered device has a report younger than
  48 h with the current lead that contains the item at the same start. A
  missing, stale, other-lead or other-start report, or any uncovered device,
  keeps the push. Inbox and email are unchanged.
- Copy is the device's language (`localReminderBody`); the server push stays in
  the account language. A schedule change made while the phone is offline keeps
  the old time until the phone reconnects; the fallback covers a changed start
  as soon as the job runs.

Deliberately fixed: the outbox dispatcher and its retry backoff, the schedule
reminder and announcement publisher tick (15 s), and push receipt polling.

### Scheduled pre-event entrance reminder

`event.reminder` is an email-only operational template scheduled from Event
settings (see [event configuration](./event-config-wallet.md#pre-event-email-reminder-h45-h52)).
The send adapter resolves event data and live ticket entitlement at dispatch,
formats the opening date/time in the recipient's language and event timezone,
and attaches the permanent entrance QR as inline `ticket.png` using
`cid:event-ticket@hackos`. Official Wallet badge PNGs are exports of the same
SVGs used in the web wallet. Revoked access or an event that has already opened
supersedes the queued email. The existing outbox handles delivery and retries.

## Shared client models (#1001)

`@hackos/shared/announcement-form` owns announcement defaults, targeting-mode
selection and edit hydration for both admin forms. Rendering, API calls and
platform date inputs remain in each app.

Schedule and activity content (including the offline scanner) use
`@hackos/shared/localized-text`: requested language → English → authored text.
Each field resolves independently; empty or whitespace-only translations are
absent. When the requested language is the authored language, canonical text
wins. Announcements retain their existing API order: requested language →
Spanish → Galician → English. Aligning announcement fallback with schedule
fallback remains a product question; #1001 does not change it.

`@hackos/shared/schedule-form` owns edit hydration, translations and submission
preparation. Canonical and translated titles are trimmed; if the canonical title
is blank, the first filled translation in `es`, `gl`, `en` order becomes canonical
and `titleLanguage` follows it. Missing translated descriptions are `null` in the
shared model; web converts nullable values to empty strings for controlled inputs
and converts timestamps to event-zone datetime-local values.

Presence duration/sums live in `@hackos/shared/presence-timeline`: invalid dates
and negative durations contribute zero, minutes are rounded, and provisional
windows stop at their deadline. Role/category labels, timezone-store behavior
and non-identifying account-removal progress parsing are also shared; browser
storage and native SecureStore remain platform adapters.

Run `pnpm --filter @hackos/shared test` for these framework-free model tests.

Inbox headers use the rendered subject, falling back to the payload title and then
the localized category. Subject/title/body are not repeated as technical detail rows.

## Editions

Announcements carry `event_key`: the admin list, by-id read, update and delete
(404 for another edition's announcement), the public feed, the
scheduled-visibility publisher and role-based audiences use the viewed edition
(role holders are those of the announcement's edition plus global roles). The
inbox (`notification_outbox`), notification preferences, push tokens and local
reminders are global and stay writable while an edition is closed. Automation
settings are current-edition settings. The announcement publisher, schedule
reminders, draft-application reminders and the pre-event email reminder do
nothing while the current edition is closed. An announcement created while
viewing another open edition is stored there but not fanned out: only the active
edition's announcements notify (`fanOutIfVisibleNow` and the publisher).

## RSVP self-reminders (H7, H52)

Every ten minutes `rsvp-reminders` collects each eligible non-participant’s own unanswered, offered RSVPs closing within 24 hours into one digest. It skips closed editions, test accounts, closed items, and any item with an answer (including unsure). A per-person, per-activity, per-edition record prevents repeat reminders; the user row is claimed with `FOR UPDATE SKIP LOCKED` and the record and outbox writes share a transaction. The digest uses the `schedule` channel preferences, gives each activity date and deadline in the event timezone, and links to My profile › RSVP. On the phone and in the inbox it names the activities and the deadline of the first one to close. The worker has its own cadence because these reminders are independent of activity reminder opt-ins and the schedule reminder switch.
