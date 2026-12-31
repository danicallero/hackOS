# Wallet passes (H28)

How tickets and badges become Apple and Google Wallet passes: what a pass shows, how a
change reaches a phone, how staff customize it and how someone gets a pass without a
session.

Code: `apps/api/src/modules/wallet/`. The event data on the pass comes from the
[event settings](./event-settings.md). Certificates and keys are set up in
[`deploy/README.md`](../../deploy/README.md) and the variables are listed in
[env vars](../operations/env-vars.md).

## Who has a valid pass

A ticket is valid while the person holds at least one role with `event_access`. Removing
the last such role voids the active passes. The `tickets` row stays, but the QR, the
passes, the scanners and check-in all check the roles each time.

## What a pass shows

Nothing about the event is stored in an issued pass: `passPayload()` reads the settings of
the pass's own edition on each download.

| Part | Content |
|---|---|
| Header | Ticket: doors-open time and date (or the hacking start), in the holder's language. Badge: its caption, because a badge has no date |
| Front | Participant, role, pass type, university and email, then up to four custom fields |
| Back | Event, venue, custom fields, organizer, directions, schedule, website and, always last, the alert field |
| Expiry | The end of the event; without one the pass never expires |

- Each automatic front field can be hidden and its caption changed
  (`packages/shared/src/wallet-pass-labels.ts`). University and email disappear when the
  person has none. The role is their highest visible one, or "Unassigned".
- Apple passes use no primary fields, because Wallet would draw them over the artwork, and
  turn off its shine. Apple shows only the front rows that fit.
- A back field whose value is a URL becomes a link.
- The link to the app needs `APPLE_PASS_APP_STORE_ID`. Without it the pass has none.

## Google specifics

- Tickets are event tickets and badges are generic passes.
  `wallet_passes.google_object_type` records which, so that expiry and account removal
  call the right endpoint. Older generic tickets are replaced when their owner asks for a
  ticket again.
- The event's name, dates, venue and template belong to a **class** shared by all its
  tickets. The class id is `GOOGLE_WALLET_EVENT_TICKET_CLASS_ID`, plus `_<eventKey>`
  except in the edition that existed before (`editions.google_class_per_edition`), whose
  saved passes keep the plain id.
- The class with the plain id must be created and approved by hand in the Google Wallet
  console. The one of a new edition is created on its first Save link, pending Google's
  review.
- **Production and staging must use different class ids**, even with the same issuer.
  Otherwise the last environment that saves the event settings overwrites the name, dates
  and venue on the other's tickets. If that happened: give staging its own class, then save
  a real change of the event settings in production. Staging tickets already saved keep
  pointing at the old class and need new objects.
- Until Google grants
  [publishing access](https://developers.google.com/wallet/tickets/events/test-and-go-live/request-publishing-access),
  only the configured test users can save passes.
- Google draws its own card, with at most three rows and ten text blocks. Back fields that
  do not fit are joined in the last block.
- The Save link is a JWT signed for the origin of `WEB_URL` that carries only the object's
  id. The content is sent first through the API, which keeps the link under Google's
  recommended 1,800 characters.
- Each Save link updates its object, but the class only when its content differs from the
  last one Google accepted. That memory is per process and lasts five minutes; saving
  settings always writes. Calls time out after 15 seconds.

## How a change reaches a phone

Saving a change to the event or the pass raises the `update_tag` of every Apple pass and
queues `logistics.wallet-sync`, which notifies Apple devices and updates the Google class
and objects. A save that changes nothing does nothing.

A pass also follows the role it shows. Every 15 seconds `logistics.wallet-role-refresh`
compares `wallet_passes.role_name`, the role each pass was last told to show, with the
holder's highest visible one, and refreshes the passes that differ. That covers a new or
lost role and a role renamed, moved or hidden, wherever it was changed.

On Apple devices:

1. `update_tag` is a whole number of epoch milliseconds, compared as a number. A new one is
   always higher than the previous, even if the database clock runs behind (#896);
   otherwise phones would not ask for the change.
2. The worker sends an empty push to each registered device, of type `alert` because iOS
   delays or drops background ones. One device failing does not stop the rest. A failed job
   runs up to five times, so a push can repeat.
3. The device asks which of its passes changed and downloads them. An unchanged pass
   answers `304`.

Traps:

- `webServiceURL` ends in `/api/wallet/apple`, **without `/v1`**: the device adds it. With
  `/v1` in it no device can register, and passes installed that way must be added again.
- When a phone does not update, look first for `wallet: device log:` in the API log.
  Wallet reports its own errors there.

## Access

| Routes | Credential |
|---|---|
| `/api/me/wallet/*` | The holder's session; only their own passes |
| `/api/wallet/scoped/*` | A [token for one pass](#a-pass-without-a-session-h15) |
| `/api/wallet/apple/v1/*` | The pass's `ApplePass` token. Asking which passes changed uses the registered device id instead, as PassKit requires |
| `POST /api/wallet/apple/v1/log` | None, because PassKit sends none. It logs at most 50 lines of 1,000 characters and changes nothing |

A voided pass can still be downloaded, with the identity removed, so the phone replaces
the old one.

## A pass without a session (H15)

Confirming a place (`POST /api/applications/confirm`) needs a verified session of the
applicant. Its answer carries `wallet_token`, so the page can offer the ticket at once.

- The token works for one person and one kind of pass, for one hour, as many times as
  needed in that hour (two wallets, a retry). `applications-expirer` deletes it a day after
  it expires.
- Only `GET /api/wallet/scoped/apple/:purpose.pkpass` and
  `GET /api/wallet/scoped/google/:purpose` accept it. They ignore the session: the pass
  belongs to the token's owner even if another account is signed in. `WalletButtons` calls
  them without cookies when it receives `accessToken`.
- The page keeps the session of the holder and signs out any other account (#369). The
  confirmation link's own token survives sign-in in the tab's session storage.
- The Apple button opens in the same tab. In a new one, the browser would leave a blank tab
  after handing the pass to Wallet.

## Customizing the pass

Event settings › Wallet edits both providers (`wallet:manage`). Shared fields are written
once.

- `wallet_settings` keeps one row per edition, and an empty column means the value of the
  deployment (`WALLET_*`, `GOOGLE_WALLET_*` and `APPLE_PASS_APP_STORE_ID`). Saving a value
  equal to the deployment's stores it empty, so a later change of the variable still
  applies. `DELETE /api/event/wallet` goes back to the deployment's values; artwork is
  reset slot by slot.
- Changes, audit row and new tags go in one transaction; the providers are updated after
  it.
- The JSON options of each provider are for fields without a control of their own. They
  cannot override identity, signing, QR, tokens, review state, revocation or the alert
  field. The provider can still reject a malformed option, so test on a phone first.
- Review accounts cannot change these settings.

### Artwork

- `POST /api/event/wallet/artwork/:slot` takes PNG, JPEG or WebP, up to 5 MB and 20
  megapixels, and stores normalized PNGs without metadata. Apple slots can receive the
  three scales; missing ones come from the largest. Strip and hero images are cropped to
  fill, and the rest keep their proportions. Sizes are in
  `packages/shared/src/wallet-settings.ts`.
- A new image is used at once. Older ones are kept, because saved passes still point at
  them. Include `wallet/` in the backups of the bucket.
- Google downloads the images, so `BETTER_AUTH_URL` must be public and use HTTPS. Apple
  passes carry them inside. The API and the worker both need the S3 settings.
- `GET /api/wallet/artwork/:id/:scale.png` is public and serves only published artwork ids.

### Directions, schedule and app links

Venue directions, the schedule and the website appear as actions on iOS 27 and as back
fields on earlier versions. On Google they are links, with the Android app as target.

## Alerts and manual refresh (H53)

`POST /api/event/wallet/operations` (`wallet:manage`, `Idempotency-Key`) starts a refresh of
every pass or an alert in the three languages. It answers 202 with an id, and
`GET /api/event/wallet/operations/:id` counts what is queued, sent, failed and skipped.

- At most three alerts in 24 hours. Real and test accounts are separate, both for that
  limit and as recipients. Only alerts are audited.
- `logistics.wallet-operations` runs every 15 seconds and sends pass by pass, with up to
  five attempts each. A restart resumes what was left. It does nothing when the edition is
  closed.
- "Sent" means that Apple or Google accepted it, not that anyone saw it.
- Apple has no message of its own: the alert changes a back field and iOS may show the
  change. Repeating the same text may show nothing. On Google each message has an id, so a
  retry does not repeat it.

## Module layout

`wallet-settings.ts` reads and formats settings, and must not import provider or worker
code; `wallet-settings-update.ts` saves them and queues `wallet-sync.ts`. This, and
`PASS_TYPE_IDENTIFIER` living in `wallet-passes.ts`, avoids an import cycle (#1144).
Issuing a pass checks the entitlement under the lock of the user's row (#1135).

Provider references:
[Google event tickets](https://developers.google.com/wallet/reference/rest/v1/eventticketclass),
[Google templates](https://developers.google.com/wallet/reference/rest/v1/ClassTemplateInfo),
[Google messages](https://developers.google.com/wallet/tickets/events/use-cases/trigger-push-notifications),
[Apple pass fields](https://developer.apple.com/documentation/walletpasses/passfieldcontent).
