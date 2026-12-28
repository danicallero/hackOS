# Event config & Apple/Google Wallet passes — architecture

Covers the `event` module (the settings of each edition, H45/H47) and how the
`wallet` module's Apple and Google Wallet passes (H28) render from it. Functional source
of truth is `docs/product/user-stories.md`; where this document and the stories
disagree, the stories win.

---

## 1. Event settings

Each edition keeps its settings in its own row of `editions`; see
[Editions and settings](../api/database-schema.md#editions-and-settings) for how to
read and write them. The event endpoints work on the current edition. Read via `GET /api/public/event`
(anonymous — the countdown feed for the website and TV panels) and
`GET/PUT /api/event`. `GET` is readable by anyone holding at least one
event-settings capability; `PUT` enforces **one capability per field group**
(H8) rather than a single blanket gate — `EVENT_MANAGE` for identity/timing,
`VENUE_MANAGE` for venue/Wi-Fi, `WALLET_MANAGE` for the pass fields,
`PRESENCE_MANAGE` for the presence policy, `INVITES_MANAGE` for the
sponsor/staff invite-claim requirements, `INTOLERANCES_MANAGE` for the
shirt-size catalog (edited from Settings → Libraries, not this page). A 403
names exactly which field(s) the caller lacks rights to
(`apps/api/src/modules/event/routes.ts`'s `EVENT_SETTINGS_CAPABILITIES` map).
`PUT` is a partial update: fields omitted from the body are left unchanged;
sending `null` clears a nullable field.

| Column | Meaning |
| --- | --- |
| `name` | Event name, shown on the public site and on the pass back. Admission emails read `name` through `lib/event-info.ts`, separately from the application form name, with the same organization-name fallback as Wallet. |
| `tagline`, `tagline_i18n` | Landing tagline (H49), edited per language (`{en, es, gl}`, API `taglineI18n`). The landing shows the visitor's language, else `tagline`, which mirrors the first non-empty translation (en, es, gl). A `PUT` with only a different `tagline` replaces the translations. |
| `timezone` | IANA zone name; formats pass dates and the exact expiry in admission emails. `lib/event-info.ts` exposes this to other modules with UTC fallback when unset. |
| `starts_at` (`event_starts_at` in the view) | **Doors open** — when attendees can arrive at the venue. This (not the hacking start) is the date/time shown on the Apple Wallet pass and Google EventTicketObject's `validTimeInterval`. |
| `ends_at` (`event_ends_at` in the view) | **Event over** — distinct from `hacking_ends_at` (multi-day events keep going after submissions close). Becomes the Apple pass's `expirationDate` and the Google object's validity end, so Wallet stops surfacing the pass afterwards. `CHECK (ends > starts)`. |
| `hacking_starts_at`, `hacking_ends_at` | The publicly-"spoken" hacking window; drives the countdown. `CHECK (ends > starts)`. |
| `show_start_countdown` | Live "hacking starts in" countdown before the start, vs a frozen duration. |
| `project_drafts_open_at`, `project_submissions_close_at` | H60 project phase bounds; editing and submission both close at `project_submissions_close_at`. A blank bound inherits `hacking_starts_at`/`hacking_ends_at`; the database clock decides the phase. |
| `project_draft_visibility` | Who besides the team sees drafts: `team_only`, `attendees` or `public`. |
| `project_gallery_opens_at`, `project_gallery_audience` | When the submitted-project gallery opens (blank = closed) and its audience: `staff`, `attendees` or `public`. |
| `project_max_team_size` | Optional team-size limit used by invitations and queue eligibility; blank is unlimited. See [projects](./projects.md). |
| `venue_name`, `venue_latitude`, `venue_longitude` | Venue; coordinates are all-or-nothing (`CHECK`) and drive the pass's lock-screen `locations` relevance. |
| `wifi_ssid`, `wifi_password` | Venue Wi-Fi shown on the TV screens (H42). Served by `GET /api/tv/config`, **never** by `/api/public/event`; an audit entry records that the password changed, not its value. See [TV screens](./tv-screens.md). |
| `tv_language` | Nullable; the fixed language every venue TV renders in, overriding the default. Set from `/tv/control`'s Display language section (`PATCH /api/tv/config`, `TV_CONTROL`), served by `GET /api/tv/config`. Never a signed-in caller's own language preference. See [TV screens](./tv-screens.md). |
| `pass_back_fields` | jsonb array of admin-defined `{label, value}` pairs appended to the pass back (schedule links, rules…). |
| `pass_front_fields` | jsonb array of up to four admin-defined `{label, value}` pairs (label ≤ 40, value ≤ 80 chars) shown on the pass front after the auto-filled holder fields (`0508`). |
| `pass_field_labels` | jsonb map of caption overrides for the pass's fixed fields. Catalog and defaults: `packages/shared/src/wallet-pass-labels.ts` (`PASS_FIELD_LABEL_KEYS`). Missing/blank keys fall back to the default. |
| `pass_field_visibility` | jsonb map of show/hide toggles for the pass's auto-filled front fields (`PASS_FIELD_VISIBILITY_KEYS`: participant, role, passType, university, email). Missing keys default to **visible**. |
| `presence_auto_entry_at`, `presence_certainty_window_minutes` | H24 automatic-presence policy: an optional common entry instant for people accredited earlier, and the estimator's certainty window. `PRESENCE_MANAGE`. |
| `require_sponsor_shirt_size`, `require_sponsor_dietary`, `require_staff_shirt_size`, `require_staff_dietary` | H10: whether an invited sponsor/staff account must supply a shirt size, and whether their claim form shows dietary-restriction fields at all. Off by default. `INVITES_MANAGE`, edited from Settings → Event → Invited accounts. |
| `shirt_sizes` | H12: the options offered by every shirt-size picker in the app (applications, invite claim, profile self-edit, staff user-edit) — a single event-wide catalog instead of a hardcoded list per screen. `INTOLERANCES_MANAGE`, edited from Settings → Libraries alongside food intolerances and universities. Array order is the dropdown order (drag to reorder; people's stored `users.shirt_size` text is untouched). Saved sizes can't be renamed in place, and `PUT` answers 409 (`error.details.shirtSizesInUse`) when it would drop a size some user still holds. |

Three distinct time windows, deliberately not one:

1. `event_starts_at`/`event_ends_at` — arrival/doors open and event over →
   printed on / expires the Wallet pass.
2. `hacking_starts_at`/`hacking_ends_at` — the countdown clock.
3. Judging window — owned by `queue_settings` (H39 room pacing); the event
   endpoints expose it read-only as `judgingStartsAt`/`judgingEndsAt`.

`GET /api/event` additionally returns the read-only `organizerName` (deploy-time
`APPLE_PASS_ORGANIZATION`) so the settings page can show what the pass's
"Organized by" back field is filled with.

### Role-derived event entitlement

`roles.event_access` is the independent admission bit configured alongside a
role's capabilities and visibility from Permissions. A user has event/app
access when any assigned, non-deleted role has `event_access = true`; losing
one role therefore does not remove access while another event-bearing role
remains. Only removal or disabling of the last such role removes the live
ticket entitlement. The historical `tickets` row is retained, but ticket QR,
wallet issuance/refresh, scanner eligibility, and check-in all re-evaluate the
same live role-derived fact. Active wallet passes are voided and the existing
SSE/Wallet sync path is used when the last role is removed.

## 2. How the pass renders (apps/api/src/modules/wallet/wallet.ts)

The Apple event-ticket bundle includes the HackUDC artwork from the supplied
design asset. `strip.png`, `strip@2x.png`, and `strip@3x.png` are generated at
event-ticket strip dimensions (375×98, 750×196, and 1125×294 pixels), keeping
the source artwork sharp at each device scale. The pass also explicitly
disables strip shine so Wallet does not alter the yellow and navy artwork.
The pass palette uses `#030846` for labels and headers, `#fafafa` for value
text such as name, email, role, and pass type, and `#a3d5ff` for the
background.

`passPayload()` reads the settings of the pass's own edition fresh on every pass fetch — nothing about
the event is baked into issued passes. Composition:

- **Header** (top corner, left-aligned): tickets show the doors-open time and
  date (`event_starts_at`, falling back to `hacking_starts_at` when no event
  start is configured), formatted "6 feb 2026" with the month abbreviated in
  the **holder's language** (`users.language` → es/gl/en locale). Badges are
  not date-bound: they show the uppercased `badgeValue` caption ("BADGE")
  instead of a date.
- **Expiry**: `event_ends_at` becomes the pass `expirationDate` (multi-day
  events end later than hacking); unset means the pass never expires.
- **Front (secondary/auxiliary) fields**: attendee name, role, pass type
  (Ticket/Badge), university, email — each auto-filled from the user row and
  each behind its `pass_field_visibility` toggle, captioned per
  `pass_field_labels`. University/email rows also drop out when the user has
  no value. The role field is simply the holder's highest-visible role name
  (`getHighestVisibleRoleName`, H8), or "Unassigned" with no visible
  role at all.
- **Custom front fields**: the `pass_front_fields` rows follow the holder
  fields in `auxiliaryFields` (keys `front-0`…). Wallet shows only as many
  front rows as fit the strip layout, so keep the total small.
- **Back fields**, in order: event name → venue name (if set) → the custom
  `pass_back_fields` list → "Organized by" (`APPLE_PASS_ORGANIZATION`).
- **App link**: when `APPLE_PASS_APP_STORE_ID` (the mobile app's numeric App
  Store ID) is set, the pass carries `associatedStoreIdentifiers` — Wallet
  shows the hackOS app on the back of the pass (Open, or Get if not
  installed) — plus an `appLaunchURL` deep link built from
  `MOBILE_APP_SCHEME`. Unset (e.g. before the app ships on the App Store),
  the pass simply has no app link.

Saving `PUT /api/event` with an actual change bumps every issued Apple pass's
`update_tag`, enqueues a wallet push, and patches the shared Google event-ticket
class, so existing passes reflect the edit promptly (no-op saves do nothing).

### Google Wallet event tickets

Google tickets use the platform's event-ticket resources, not Generic passes.
Each edition uses its own Google Wallet class ID (`editions.google_class_per_edition`):
the pre-existing edition keeps the configured `GOOGLE_WALLET_EVENT_TICKET_CLASS_ID`
(and un-suffixed generic class IDs) so already-saved passes keep working, while
other and newly created editions append `_<eventKey>` so past and current editions
never overwrite each other's event name, dates, or venue. Create and approve each
new edition's derived `<GOOGLE_WALLET_EVENT_TICKET_CLASS_ID>_<eventKey>` class in
the Google Wallet console before issuing event tickets for it.

- `/api/me/wallet/google/ticket` signs a `savetowallet` JWT containing one
  `eventTicketObject` referencing the approved class configured by
  `GOOGLE_WALLET_EVENT_TICKET_CLASS_ID` (currently
  `3388000000023085754.pass.org.gpul.hackudc`).
  The object is synchronized through REST first; the JWT carries only its ID.
  The object ID is unique and contains no internal user ID.
- The JWT includes the required `origins` claim, derived from the `WEB_URL`
  origin, and is signed with the configured service-account key using RS256.
  The resulting link follows Google's `https://pay.google.com/gp/v/save/<JWT>`
  format and is kept below Google's recommended 1,800-character limit by the
  compact payload.
- Event name, doors-open/start/end times, structured venue, venue coordinates, the
  ticket holder, ticket number, QR barcode, and validity interval are sent in
  the shapes documented by Google's [EventTicketClass](https://developers.google.com/wallet/reference/rest/v1/eventticketclass)
  and [EventTicketObject](https://developers.google.com/wallet/reference/rest/v1/eventticketobject)
  APIs. Class refreshes use `PATCH eventTicketClass/{resourceId}`; object
  invalidation uses `PATCH eventTicketObject/{resourceId}`.
- The class owns the display template: the card rows and details explicitly
  reference the event date, venue, holder, type, and ticket number. Optional
  `GOOGLE_WALLET_LOGO_URL`, `GOOGLE_WALLET_HERO_IMAGE_URL`,
  `GOOGLE_WALLET_WIDE_LOGO_URL`, and `GOOGLE_WALLET_BACKGROUND_COLOR` control
  class branding. Google Wallet caches saved passes, so remove and re-add an
  existing test pass after a class/template or image change.
- Badges remain Generic passes. The `wallet_passes.google_object_type` column
  records the resource family so expiry and account-removal cleanup never call
  a Generic endpoint for an Event Ticket. Existing production ticket rows are
  backfilled as `generic` and are retired/expired when their owner next asks
  for a Google ticket; new ticket rows are `event_ticket`.

The `GOOGLE_WALLET_EVENT_TICKET_CLASS_ID` class must be created and approved
before issuance. Editions with their own class (`<class id>_<eventKey>`) get it
created, pending review, on their first Save URL. The API
synchronizes the class and object before issuing an ID-only save JWT; the
holder's save attaches that object to Wallet. The worker updates existing
classes and objects after configuration edits. Complete the issuer's
[publishing-access](https://developers.google.com/wallet/tickets/events/test-and-go-live/request-publishing-access)
requirements; Demo Mode is limited to configured test users.

### Google deployment isolation and branding (H28)

Production and staging **must use different approved
`GOOGLE_WALLET_EVENT_TICKET_CLASS_ID` values**, even when they share an issuer
and service account. Google stores the event name, dates, venue, and template
on the class. If both environments reference the same class, the last event
settings save overwrites those shared fields for tickets from both deployments.
The default class ID is also shared under one issuer; configure explicit IDs.

Create/approve a class for each deployment in the Google Wallet console, set
its full `<issuer>.<identifier>` ID in that deployment's API and worker env,
and recreate both services. Production should retain the original class if
production tickets already reference it; move staging to a new class, then
save an actual event-setting change in production to restore the original
class's content. Previously saved staging tickets still reference the old
class and need replacement objects with new IDs; changing an env var or
removing/re-adding the same object does not move them.

`GOOGLE_WALLET_BACKGROUND_COLOR` defaults to Apple's light blue `#a3d5ff`.
An explicit env value overrides it. Google uses its own native layout and text
colors; logo/hero/wide-logo images must be publicly accessible HTTPS URLs set
through `GOOGLE_WALLET_LOGO_URL`, `GOOGLE_WALLET_HERO_IMAGE_URL`, and
`GOOGLE_WALLET_WIDE_LOGO_URL`. Apple bundles its artwork in the pass instead.
Existing Google objects carry their own background color, so a class color
change alone does not recolor those objects. The runtime refresh now also
patches individual objects.

Module ownership avoids an import cycle (#1144): `wallet-settings.ts` holds
read/format helpers and deployment defaults and imports no provider or worker
code; `wallet-settings-update.ts` owns save/reset/artwork writes and enqueues
`wallet-sync.ts`; `PASS_TYPE_IDENTIFIER` lives in `wallet-passes.ts` so the sync
worker never imports the pass builder.

Pass bookkeeping in `wallet/wallet-passes.ts` shares the role-graph/user
lock and entitlement check across issuance and Google resource migration. A
single local helper inserts new pass records inside the caller’s
transaction; provider payloads and signing remain unchanged (#1135).

### How a device learns about a change (H28)

The pass's `webServiceURL` is `{BETTER_AUTH_URL}/api/wallet/apple` — the
**base without `/v1`**, because the device appends `v1/…` itself (Apple's
endpoint templates are `{webServiceURL}/v1/devices/…`). Baking `/v1` into it
made every device call `/v1/v1/…`, so registrations 404'd and nothing below
ever ran. Passes installed while the URL was wrong never registered and can't
be pushed a fix — holders must re-add the pass.

1. The API bumps `wallet_passes.update_tag` — canonical format is **integer
   epoch milliseconds** (older rows may contain mixed seconds/milliseconds, which
   broke the text comparison in step 3 and devices never refetched).
   Event-wide bumps use the greater of database epoch milliseconds and one
   above the highest existing Apple tag, with a per-row increment floor for
   concurrent bumps. This keeps them strictly ahead of a device's previous
   cursor even when the database clock lags the Node issuance clock (#896).
2. The `logistics.wallet-sync` worker sends an APNs push per registered device
   (`apple-push.ts`): empty payload, `apns-topic` = pass type id,
   `apns-push-type: alert` (background pushes get throttled/dropped by iOS).
   Provider/device failures are collected after fan-out, so they do not block
   other recipients. Failed jobs retry up to five attempts with exponential
   backoff starting at five seconds; retries can repeat successful pushes.
3. The device (pushed or pull-to-refresh) polls
   `GET /v1/devices/…/registrations/{ptid}?passesUpdatedSince=X`, where `X` is
   the `lastUpdated` we sent it last time; `appleChangedSerials` compares tags
   **numerically** and returns the changed serials. This collection request has
   no `Authorization` header: the registered device library identifier is its
   shared secret. Only that device’s registered Apple passes are returned.
4. The device refetches each changed pass; the pass GET serves `Last-Modified`
   (from `update_tag`) and answers `304` to a matching `If-Modified-Since`.

Wallet logs its client-side errors to `POST /v1/log` — those lines are printed
with a `wallet: device log:` prefix, and are the first place to look when a
phone won't update.

### Access boundary

`GET /api/me/wallet/apple/:purpose.pkpass` and the Google save-url endpoint
are authenticated self-service routes: a signed-in user can issue only their
own pass. The `/api/wallet/apple/v1/*` device protocol deliberately does not
use browser sessions; registration, unregistration, and pass downloads require
`Authorization: ApplePass <authenticationToken>`. Changed-pass polling authenticates
with the registered device library identifier, as required by PassKit, and
returns only that device’s registered Apple serials. Device logs (`POST /v1/log`)
need no credential either, since PassKit sends none: the API prints at most 50
quoted lines of 1000 characters per report and changes nothing else.

## 3. The settings page (apps/web/src/app/(app)/settings/event/page.tsx)

Six capability-gated tabs: Event, Venue, Apple Wallet pass, Presence, Invited
accounts, and Danger zone. Editable categories use open sections and save only
their own fields through `PUT /api/event`; leaving a section with unsaved edits
requires confirmation. The active tab names its panel without a repeated section
header. A shared save footer pairs the submit button with the persistent save
state; successful saves also use the app's Sileo toast. Forms retain native Enter
submission from inputs. Multi-column fields align at the start so helpers do not
move neighboring labels or controls. The danger zone keeps the three-stage event-wide reset
confirmation (H16–H40/H53). Judging hours live in Event settings → Dates and times, and share the
`/api/queue/settings` resource (`QUEUE_ADMIN`, audited as `queue_settings`) with the pre-call
notice (notify a team when its estimated wait is under N minutes, 0–240) and the called-too-long staff warning
(1–240). The automatic reminder and Live Activity timings are in Event settings → Notifications and → Live Activities.

Every date is in Dates and times
([navigation](../design/navigation.md#dates-and-times)) and saves through one resource,
described [below](#event-dates-h11-h17-h24-h39-h47-h52). A form inside a settings card sets `--form-footer-bg` so its sticky
footer matches the card instead of the shell. Every populated date shows the event
timezone; previews follow the draft timezone before saving. Venue and Wi-Fi
share one save action at the end. Presence-policy consequences stay beside the
two controls, rather than behind a disclosure. Invite toggles distinguish a
required shirt size from optional dietary information. Wallet-pass conventions:

- Caption inputs are prefilled with the **resolved** caption (override or
  default) — no placeholders; what you see is what the pass prints. On save,
  captions equal to the default are dropped so they keep tracking it.
- Auto-filled fields never ask for a value: front rows name the field without
  explaining obvious values; the university row notes its empty-value behavior.
  Built-in back rows display the live value they'll carry
  (event name, venue name, `organizerName`).
- Back-field caption and custom label/value inputs have persistent labels.
  Less-frequent back-field edits remain behind a disclosure; the preview stays
  visible while editing.
- Venue coordinates accept decimal degrees (dot or comma decimals) or DMS
  ("43°19′58″N", with `O` accepted for Spanish "Oeste"), and a full pair
  pasted into either box fills both — parsing lives in
  `apps/web/src/lib/coords.ts`; the API itself only speaks signed decimals.

## 4. Getting a pass after confirming a place (H15)

The acceptance email's "Accept my spot" link (H15) lands on
`apps/web/src/app/(auth)/applications/confirm/page.tsx`, which POSTs the token
to `POST /api/applications/confirm` after an explicit click. The endpoint
requires a verified session belonging to the applicant. Visitors without
a session sign in to My applications and confirm from their application.

- The confirm response carries `wallet_token` (plus `user_id` and a masked
  email). It is a row in `wallet_access_tokens`
  (`wallet/wallet-access.ts`): random, bound to one
  `(user, purpose)`, valid for **one hour**, multi-use inside that window
  (adding the pass to both wallets, or retrying, is normal). The
  `applications-expirer` tick drops rows a day past expiry.
- The only routes that accept it are
  `GET /api/wallet/scoped/apple/:purpose.pkpass?token=…` and
  `GET /api/wallet/scoped/google/:purpose?token=…`. They ignore `req.userId`
  entirely: the pass belongs to the token's user even if a *different* account
  is signed in on that browser. A ticket-scoped token cannot fetch a badge
  pass. Anything else — `/api/me`, `/api/me/wallet/*` — still answers 401.
- The page shows Add to Apple/Google Wallet alongside a visible QR for scanning
  at the door.
- The page shows the holder’s name and masked email, Wallet buttons and the
  ticket QR together. A session belonging to the holder is preserved and
  the onboarding button opens the onboarding journey. Scoped pass requests
  always use the credential’s owner.

`WalletButtons` (`apps/web/src/components/common/wallet-buttons.tsx`) is shared
by this page and the Wallet section of My profile (`/settings/profile?tab=wallet`); passing `accessToken` switches it to
the scoped routes and to `credentials: "omit"` fetches, so the request carries
no cookie at all. The Apple Wallet badge is a same-tab link: the browser must
hand the `.pkpass` response to Wallet without creating a blank tab that the
holder has to close manually.

## Event dates (H11, H17, H24, H39, H47, H52)

`GET /api/event/dates` reads the event's dates, the judging window and, with
`applications:manage`, each application form's window. `PATCH /api/event/dates`
takes any subset of them and commits everything in one transaction, with one
audit row per owner (`event_config`, `queue_settings`, `application`), or stores
nothing. It accepts `Idempotency-Key`. A 403 names every field whose capability
is missing.

The order rules live in `packages/shared/src/event-dates.ts`, used by both the
API and the form: the event, hacking and judging end after they start, project
submissions close after creation opens, and the email goes out before the event
starts. An application window closes after it opens. A 400 names the pair
(`later`, `earlier`). Only a pair the request changes is checked, so an older
conflict does not block someone who cannot edit it. Nothing else
relates one phase to another. Submissions may close after judging starts: the form
warns on that row, without blocking the save, because queues are generated from
the projects already submitted and later ones do not join them on their own.

`projectDraftsOpenAt` and `projectSubmissionsCloseAt` are null while they follow
hacking. The common entry time is always its own instant; the form ties it to
the event start while both are equal.

## Pre-event email reminder (H45, H52)

The reminder is one more row of Dates and times: it is not sent, or it has a
send date. `PATCH /api/event/dates` and `PUT /api/event` accept optional `eventReminderScheduledAt` (ISO instant;
null cancels). Event identity, dates, reminder and audit commit together. The
field requires `EVENT_MANAGE`; scheduling needs a non-empty name and a future
send time before `event_starts_at`. Scheduling and the due worker use the
PostgreSQL clock; regression tests derive invalid instants from that clock so
host/database skew cannot bypass the rejection or rollback assertions (#894,
#895). GET includes the latest `eventReminder`
status (`scheduled`, `queued`, `cancelled`, `expired`) and recipient count.

Migration 0603 stores reminder history, with at most one pending schedule.
The 15-second `event-email-reminders` worker claims due rows with `FOR UPDATE
SKIP LOCKED`, then atomically enqueues one email per active, non-synthetic
`user_event_access` holder. Multiple qualifying roles do not duplicate emails.
This event-wide operational email is sent to every eligible account, independent
of optional activity subscriptions. After doors open, a missed schedule expires.

Delivery checks current access and the opening time again. Dates use each
recipient's language and the event timezone. The permanent entrance token is
rendered locally as a PNG QR and attached inline (CID); no external QR service
receives ticket credentials. Official Apple/Google Wallet artwork is exported
from the SVGs already used in the profile's Wallet section to email-compatible PNGs, preserving the
artwork and aspect ratio; Galician uses Spanish artwork. Email buttons open
`/wallet?add=apple` or `?add=google`, retaining the action through login;
`/wallet` redirects to `/settings/profile?tab=wallet` with `add` intact, and
the Wallet section then requests the authenticated recipient's pass. A separate
`/wallet` link remains available. No long-lived sessionless Wallet credential is issued.

## Runtime editor, artwork, actions, and manual operations (H28/H53)

Settings → Event → Wallet passes now controls both providers. Existing
`passFieldLabels`, `passFieldVisibility`, `passFrontFields`, and `passBackFields` drive Apple
fields and Google card/detail templates. Google carries custom front fields as
object text modules (`front_N`) after the holder fields; the card shows the
first three rows and the rest stay in the details template. Google renders its own native card;
it shows at most ten text modules per class/object, so overflow back fields
are grouped in the last details block rather than dropped. URL-valued back
fields become clickable links. Dates use doors-open time on both platforms.

The `wallet_settings` table (`0501`, keyed per edition by `event_key` since `1046`,
with nullable override columns and `id = 1` kept on the current edition for
rolling-deploy compatibility) stores common background,
Apple value/label colors, website, schedule deep link, action visibility,
App Store ID, Android package/store link, and native Apple/Google options.
`GET/PUT /api/event/wallet` requires `WALLET_MANAGE`; writes are audited in
one transaction with the Apple update-tag bump, then provider refresh is
queued. The editor groups shared content and actions, Apple-only options,
Google-only options, then each provider's artwork. Shared front/back fields
are entered once and reused by both providers. Apple description, logo text,
sharing, and Google issuer/country have labeled controls; provider JSON is an
expert-only disclosure for fields without a dedicated control (semantic tags,
templates, messages, and links). Signing/account identity, pass identifiers, QR credentials,
authentication tokens, provider review state, and revocation state cannot be
overridden. Apple always retains its managed alert field. A malformed
provider-specific option can still be refused by the provider; use the linked
native schemas and verify on devices before event-wide use.
Every unsaved setting resolves from its deployment environment: the existing
`GOOGLE_WALLET_BACKGROUND_COLOR`, `APPLE_PASS_APP_STORE_ID`, Google image URLs,
and `MOBILE_APP_SCHEME`, plus the `WALLET_*` appearance, link, and native-option
variables. A Save leaves fields equal to the current deployment value unset,
so later environment changes still flow through to untouched fields.
`DELETE /api/event/wallet` clears the field overrides and restores
those environment values; artwork uses its own per-slot reset. This lets a
deployment retain its own branding until a manager intentionally saves an
override, and reverts cleanly when one is removed.

### Artwork served by hackOS

`GET /api/event/wallet` returns the selected artwork and default previews.
The Apple icon, logo, and strip previews are served from the exact bundled
files in `apps/api/assets/apple-wallet` by
`GET /api/wallet/artwork/default/:slot/:scale.png`; the bundled logo currently
has 1× and 2× files, while the icon and strip have all three scales. Unset
Google slots preview their deployment image URL, when configured.

`POST /api/event/wallet/artwork/:slot` accepts PNG/JPEG/WebP up to 5 MB per file and
20 megapixels. Apple uploads can contain `file` (1×), `file2x`, and `file3x`
in one request. Sharp validates/decodes each image, strips source metadata,
rotates for orientation, and generates normalized PNG files in S3. Missing
Apple scales are derived from the largest uploaded variant. Apple slots
include icon, logo, strip, background, thumbnail, and footer, at 1×/2×/3×.
Google slots include logo, wide logo, hero, and details image. Strip/hero
images use cover cropping; the other slots preserve proportions with transparent
padding. Shared slot dimensions live in `packages/shared/src/wallet-settings.ts`.
Uploads select the new revision immediately and enqueue pass updates. Reset
restores bundled Apple artwork or the deployment-configured Google image.

The public `GET /api/wallet/artwork/:id/:scale.png` route serves only published
artwork IDs, with immutable caching. It never accepts arbitrary storage keys.
Google receives these API URLs; Apple embeds the S3 bytes in the signed pass.
Both API and worker need the existing S3 configuration. `BETTER_AUTH_URL`
must be publicly reachable over HTTPS for Google to fetch the artwork.
Previously published image revisions remain available because saved passes
and provider caches can still reference them. Include this prefix in S3 backups.

### Actions and app links

Apple's iOS 27 `featuredActions` supports two native action tiles: `place` for
venue directions and `viewSchedule` for the configurable app schedule link
(default `hackos:///schedule`). Older OS versions retain the same actions as
clickable back fields, plus the website (default `https://os.hackudc.com`).
Tickets also supply venue/date semantic metadata. This change preserves the
classic event-ticket artwork; adopting a poster style requires its documented
semantic fields and image assets through native options.

Google uses directions/website/schedule links and `appLinkData`:
`androidAppLinkInfo.appTarget.packageName` defaults to `com.hackudc.os` and
`webAppLinkInfo` points to the website. The Play Store URL is also available
in pass details. Native JSON overrides can customize these targets. Google
controls how its client renders the app/open/install affordance.

### Manual alerts and refresh

`POST /api/event/wallet/operations` accepts either `{kind:"refresh"}` or
`{kind:"alert",translations:{es:{title,body},gl:{title,body},en:{title,body}}}`.
Both require `WALLET_MANAGE`, support Idempotency-Key (only the alert is audited), and return
202 with a durable operation ID and delivery counts. Recipients are active,
entitled passes in the operator's real/synthetic scope. Event-wide settings
and graphics cannot be modified by synthetic operators. A row lock serializes
the event-wide limit of three alerts per scope per rolling 24 hours.

The `logistics.wallet-operations` tick runs every 15 seconds, claims individual
pass deliveries with a lease, and retries each independently up to five times
with exponential backoff. No provider call holds the producer transaction.
Restarting a worker resumes pending rows. `GET /api/event/wallet/operations/:id`
reports queued, sent, failed, and skipped counts, scoped to real/test accounts.
“Sent” means provider acceptance, not a delivery/read receipt.

Apple APNs is a refresh signal, not an arbitrary notification payload. Alerts
update a persistent back field with `changeMessage:"%@"`; iOS may show the
changed value after fetching the pass. Identical repeated message text need
not create a second notification. Google uses object-level
`addMessage` with `TEXT_AND_NOTIFY`, checking the stable operation message ID
before retrying to avoid duplicate messages after an interrupted response.
Notifications depend on provider limits, user preferences, and connectivity.

A manual refresh advances Apple tags and requests a fetch; Google patches the
class and full individual object, including fields, color, graphics and
validity. Google Save links now synchronize full class/object content through
REST and carry only the object ID in the signed JWT, keeping long customization
out of Google's recommended 1,800-character save URL. The configured ticket
class must already be approved and isolated per environment.

**Save URL latency.** Each Save URL PATCHes its object, but the shared class is
PATCHed only when its body differs from the last one Google acknowledged
(SHA-256 of the exact body about to be sent), so a config edit is always
written immediately. Concurrent identical syncs share one request. The memo
records only acknowledged writes (never a 404 for a not-yet-created class or a
failure), is dropped if a different body was attempted meanwhile, and expires
after five minutes to bound drift from out-of-band edits. Worker refreshes and
settings saves (`refreshGoogleEventTicketClass`) always write. The OAuth token
exchange is singleflight per process and a failed exchange is not cached; both
Google calls time out after 15 s. The memo is per process: each API instance
may issue one class PATCH per body.

Primary provider references:
- [Google event pass builder](https://developers.google.com/wallet/tickets/events/resources/pass-builder)
- [Google card/detail templates](https://developers.google.com/wallet/reference/rest/v1/ClassTemplateInfo)
- [Google messages and notifications](https://developers.google.com/wallet/tickets/events/use-cases/trigger-push-notifications)
- [Google app links](https://developers.google.com/wallet/reference/rest/v1/AppLinkData)
- [Apple featured actions](https://developer.apple.com/videos/play/wwdc2026/209/)
- [Apple pass fields and change messages](https://developer.apple.com/documentation/walletpasses/passfieldcontent)

## Web category ownership

Event settings is a list of capability-gated categories (`/settings/event`) and
opens one bounded category at a time (`?tab=`) with a back link; leaving a category with unsaved edits (back link, browser Back, sidebar) asks for confirmation. Every event date lives at `?tab=dates`; judging hours there require `queue:admin`. Wallet has one Save changes
action shared by its Fields and Appearance views. Images and delivery are
separate views; `?tab=wallet&wallet=appearance|artwork|delivery` preserves
shareable subview links and browser history. It saves the two
existing resources in sequence; failures remain visible for retry, rather than
claiming an atomic cross-resource update. Artwork upload/reset and pass delivery
are immediate operations with their own lifecycle. Nullable runtime overrides
and deployment fallback resolution remain unchanged.

## Edition-scoped onboarding

`editions.is_current` marks the current edition. The first rename from `default` adopts legacy application and role evidence; later renames start fresh onboarding and RSVP state while preserving old rows. `onboarding_config` and `onboarding_revision` are managed by `GET/PUT /api/event/onboarding` under `event:manage`; see [onboarding](./onboarding.md).
