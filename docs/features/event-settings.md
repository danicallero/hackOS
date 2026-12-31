# Event settings (H45, H47, H52)

The settings of an edition: who can change each one, which date drives what, and the
email sent before the event. The Wallet pass that uses many of them is in
[Wallet passes](./wallet-passes.md).

Each edition keeps its settings in its own row of `editions`.
[Editions and settings](../api/database-schema.md#editions-and-settings) explains how to
read and write that row from code.

## Reading and writing

| Route | Who | Does |
|---|---|---|
| `GET /api/public/event` | Anyone | Name, dates and what the website and the TVs count down to |
| `GET /api/event` | Any event-settings capability | Everything, plus read-only `organizerName`, `judgingStartsAt` and `judgingEndsAt` |
| `PUT /api/event` | One capability per group of fields | Partial update: a missing field keeps its value and `null` clears it |
| `GET`/`PATCH /api/event/dates` | One capability per field | The dates, see [below](#event-dates) |

They work on the current edition. The capability of each field is in
`EVENT_SETTINGS_CAPABILITIES` (`apps/api/src/modules/event/routes.ts`), and a 403 names the
fields the caller cannot change:

| Capability | Fields |
|---|---|
| `event:manage` | Name, tagline, time zone, dates, project rules, onboarding |
| `venue:manage` | Venue and Wi-Fi |
| `wallet:manage` | Pass fields |
| `presence:manage` | Common entry time and certainty window |
| `invites:manage` | What sponsors and staff must fill in when they accept an invitation |
| `intolerances:manage` | Shirt sizes and the default deadline of the RSVPs |

## Settings with a rule behind them

| Setting | Rule |
|---|---|
| `name` | Never empty in the row, because it labels the edition. The API returns null while nobody has named the event, and emails and passes then use the organization's name |
| `tagline_i18n` | One text per language (H49). `tagline` mirrors the first one written, in the order English, Spanish, Galician. A `PUT` with only a new `tagline` replaces the translations |
| `timezone` | Formats the dates of passes and emails; UTC while unset |
| `venue_latitude`, `venue_longitude` | Both or neither. They make the pass appear on the lock screen near the venue. The form also reads degrees, minutes and seconds, and a pair pasted in either box (`apps/web/src/lib/coords.ts`) |
| `wifi_ssid`, `wifi_password` | Shown on the TVs (H42) through `GET /api/tv/config` and never in `GET /api/public/event`. The audit row says the password changed, without its value. It is erased when another edition becomes current |
| `tv_language` | Language of every venue TV, set from `/tv/control` ([TV screens](./tv-screens.md)) |
| `presence_auto_entry_at`, `presence_certainty_window_minutes` | Entry time given to people accredited earlier, and how long a scan proves presence, 15 minutes to 7 days (H24) |
| `require_sponsor_*`, `require_staff_*` | Off by default. The shirt size becomes required and the diet fields appear in the invitation form (H10) |
| `shirt_sizes` | The options of every shirt-size picker (H12), in the order shown. A size someone still has cannot be removed: 409 with `shirtSizesInUse` |
| `project_*` | Phases, draft visibility, gallery and team size, edited in `/projects/settings` ([projects](./projects.md)) |

## Event dates

Four windows are separate on purpose:

| Window | Drives |
|---|---|
| `starts_at`, `ends_at`: doors open and event over | The date and expiry of the Wallet pass |
| `hacking_starts_at`, `hacking_ends_at` | The countdown, and the project phases while those have no date of their own |
| `helpers_start_at`, `helpers_end_at` | The hours the support team can state (H62). Each follows the hacking until it has a date of its own |
| Judging, in `queue_settings` | The rooms (H39). `queue:admin` |

`PATCH /api/event/dates` takes any subset of the event dates, the judging window and, with
`applications:manage`, the window of each application form (H11). It saves everything in
one transaction, with an audit row per owner, or nothing. It accepts `Idempotency-Key`.

The order rules are in `packages/shared/src/event-dates.ts`, used by the API and the form:

- The event, hacking and judging end after they start, project submissions close after
  creation opens, the support team ends after it starts, an application window closes after it opens, and the reminder email goes
  out before the event starts. A 400 names the pair.
- Only the pairs a request changes are checked, so an older conflict does not block
  someone who cannot fix it.
- Submissions may close after judging starts. The form warns, because queues are generated
  from the projects already submitted and later ones do not join on their own.

## Pre-event email reminder (H45, H52)

One email to everyone with access to the event, with their ticket QR and the buttons to
add it to a wallet. It is scheduled as one more date (`eventReminderScheduledAt`,
`event:manage`; null cancels it).

- It needs a named event and a time in the future, before the doors open. The check and
  the worker use the database clock, because the host's may differ (#894, #895).
- Only one can be pending. `GET /api/event` returns the latest one with its status
  (`scheduled`, `queued`, `cancelled`, `expired`) and number of recipients.
- The `event-email-reminders` worker looks every 15 seconds and queues one email for each
  active, non-test account with event access. It does not depend on notification
  preferences.
- It expires if the doors have opened or the event has no name. Delivery checks access and
  the opening time again.
- The QR is drawn locally and attached to the message, so no outside service receives the
  ticket.
- To ask people to give their place back if they are not coming, use a
  [place reminder](./campaigns/email-audience.md#giving-a-place-back-h15) in a campaign.
- The buttons open `/wallet?add=apple` or `?add=google`, which keep the action through
  sign-in and end in the Wallet section of My profile. The email carries no link that
  works without a session.

## The settings page

`/settings/event` lists the categories the person may open and shows one at a time
(`?tab=`). Each has its own capability and saves only its own fields.

| Group | Categories |
|---|---|
| General | Event, dates, venue, notifications, editions |
| Participation | Onboarding |
| Access | Invitations, Wallet |
| Danger zone (`*`) | Event-wide reset, with three confirmations |

- Notifications holds the automatic reminders and the Live Activities (`event:manage`), and
  the judging alerts (`queue:admin`): notice before a call and "called too long".
- Other settings live with what they configure: projects in `/projects/settings`,
  certificates and presence in `/certificates/settings`, shirt sizes in Libraries. Links
  to their former tabs redirect.
- Wallet saves its fields and its appearance one after the other. They are two resources,
  so one can fail alone, and the page says which.
