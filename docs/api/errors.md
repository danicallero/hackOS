# API: errors

Part of the [API reference](../api-reference.md).

## Errors

Route handlers throw `AppError` subclasses from `runtime/errors.ts` — never
return silent success or swallow a failure. The global error handler
(`lib/error-handler.ts`) maps them to one stable shape. Form-answer validation
(`validateResponses`, `details.fields`/`details.fieldReasons`) lives in
`lib/form-validation.ts` and is shared by applications and projects:

```json
{ "error": { "code": "conflict", "message": "...", "details": {} } }
```

| Class | Status | `code` |
|---|---|---|
| `BadRequestError` | 400 | `bad_request` |
| `UnauthorizedError` | 401 | `unauthorized` |
| `ForbiddenError` | 403 | `forbidden` |
| `NotFoundError` | 404 | `not_found` |
| `FileTooLargeError` | 413 | `payload_too_large` — `details.code` `file_too_large`, `details.maxMb` |
| `UpgradeRequiredError` | 426 | `upgrade_required` — installed mobile build below the minimum (#999) |
| `MaintenanceError` | `MAINTENANCE_STATUS` (`@hackos/shared/maintenance`) | `MAINTENANCE_CODE` — a restore holds the maintenance lock (#539) |
| `ConflictError` | 409 | `conflict` — capacity full, a double transition, a stale badge, an already-used token |
| `EditionClosedError` | 409 | `edition_closed` — a write into a closed (read-only) edition |
| `TooManyRequestsError` | 429 | `too_many_requests` — carries `retryAfterSeconds` |
| `ServiceUnavailableError` | 503 | `service_unavailable` — a dependent provider/credential isn't configured (e.g. unset Wallet signing keys), or no database connection could be opened |

A request Fastify itself rejects before the handler (a malformed JSON body, an
unsupported media type, an oversized payload) keeps its 4xx status with
`code: "bad_request"`; it is never a 500. An empty body declared as
`application/json` is read as no body (`app.ts`), so body-less actions such as
`POST /api/helpdesk/requests/:id/cancel` work either way; a route that requires
a body still answers 400 `validation`.

### No database connection

A connection to Postgres that drops while it is opening is opened again, up to
three times (`db/pool.ts`). No query has been sent yet, so nothing is repeated.
If none opens, or the pool has none free in time, the answer is 503 with
`Retry-After`, never a 500. Better Auth hides the reason behind its own 500, so
the session lookup and the auth routes take it from the request context
(`dbCheckoutError`). A connection lost during a query still answers 500: its
effect may be unknown.

### Machine-readable reasons (#996)

`error.code` stays the generic class code above. When a client has to tell
two failures of the same class apart (retry vs. delete a scan, which form
message to show), the error carries a stable reason in **`details.code`**.
Clients branch on `details.code` — never on `message`, which is English copy
and may be reworded. Reason names live in `packages/shared/src/error-reasons.ts`
(`ERROR_REASONS`), imported by API, web and mobile; add new ones there. Web and
mobile read it with `apiErrorReason(err)`, which falls back to the top-level
code when there is no reason.

| Reason (`details.code`) | Status | Meaning |
|---|---|---|
| `idempotency_in_flight` | 409 | Same `Idempotency-Key` still being processed; retry shortly |
| `idempotency_payload_mismatch` | 409 | `Idempotency-Key` reused with a different request |
| `scan_timestamp_in_future` | 400 | Offline scan `scannedAt` is ahead of the server clock |
| `scan_repeat_unconfirmed` | 409 | The person already has a scan of this activity; nothing was recorded (H25, H26) |
| `badge_revoked` / `ticket_revoked` | 409 | Also the top-level `code`, kept for installed clients |
| `team_member_busy` | 409 | A team member is busy in another judging room (H30) |
| `schedule_ends_before_starts` | 400 | Schedule item ends at or before it starts |

| `schedule_item_not_found` | 404 | Schedule item does not exist |
| `project_window_closed` | 403 | Projects are created, joined, edited, submitted and withdrawn only inside their window (H16, H19, H20) |
| `file_too_large` | 413 | An upload is over its limit; `details.maxMb` is the limit that applied, which the copy shows. Every upload is capped at 5 MB, except the MP4 videos of a campaign (100 MB, #1420); a form file field's `max_file_size_mb` can only lower it (blank or above 5 counts as 5) |
| `campaign_not_found` / `campaign_archived` | 404/409 | No such campaign in the viewed edition / it is read-only until restored (#1420) |
| `campaign_piece_not_found` / `campaign_piece_version_not_found` | 404 | No such piece in this campaign / no such version of the piece (#1420) |
| `campaign_piece_archived` / `campaign_piece_changed` | 409 | The piece is read-only until restored / someone saved another version first; `details.latestVersion` is the current one (#1420) |
| `campaign_asset_not_found` / `campaign_asset_in_use` | 404/409 | No such image or video in this campaign / a version of a piece or a delivery uses it, so it can only be archived (#1420) |
| `brand_file_not_found` | 404 | The edition has no file in that slot of its brand (#2138) |
| `brand_file_unsupported` | 400 | The bytes are not a PNG or an SVG that can be read (#2138) |
| `brand_file_reaches_out` | 400 | The SVG loads something from outside it, or has styles that could (#2138) |
| `brand_file_proportions` / `brand_file_too_small` | 400 | The drawing does not have the proportions of its slot / is a PNG smaller than it. `details.width` and `details.height` are the slot's (#2138) |
| `brand_font_unsupported` | 400 | The bytes are not a TTF or an OTF that can be read, or it is a variable font (#2138) |
| `brand_font_incomplete` | 400 | The font lacks characters of Spanish, Galician or English. `details.characters` lists them (#2138) |
| `brand_colors_unreadable` | 400 | A text would have too little contrast in these colors. `details.pairs` lists each text with the color behind it; `beacon` is the fixed light of the beacon (#2138) |
| `brand_dark_too_light` | 400 | `dark` is not darker than the colors in `details.colors` (#2138) |
| `campaign_asset_unsupported` | 400 | The bytes are not a PNG, JPEG, WebP or MP4 that can be read (#1420) |
| `campaign_render_not_configured` | 503 | This deployment has no render worker; `details.missing` names the variables (#1420) |
| `campaign_render_invalid` | 400 | The version cannot be drawn as it is; `details.problems` lists each problem by language and field or image (#1420) |
| `campaign_brand_missing` | 409 | The edition's brand has no file in some slots the piece uses, `details.slots` (#2138) |
| `campaign_template_unknown` / `campaign_template_changed` | 400/409 | The piece's template does not exist / it has another version since the piece was saved, `details.currentVersion` (#1420) |
| `campaign_render_not_found` / `campaign_render_finished` / `campaign_render_limit` | 404/409/409 | No such render in this campaign / it can no longer be canceled / the person has `details.limit` pending (#1420) |
| `campaign_name_not_public` | 409 | A rendered file shows a name its owner does not share now (H18, #1420) |
| `campaign_result_not_public` | 409 | Approving a delivery that tells a result not public yet needs `confirmUnpublishedResult` (H60, #1420) |
| `campaign_delivery_not_found` / `campaign_delivery_canceled` | 404/409 | No such delivery in this campaign / it is final (#1420) |
| `campaign_delivery_not_email` | 400 | Email content, its preview or its test in a social delivery (H52, #1420) |
| `campaign_email_test_recipient_refused` | 400 | A test only goes to verified accounts that can see campaigns; `details.refused` has the positions of the others in `to` (H54, #1420) |
| `campaign_email_test_too_heavy` | 409 | The images of one language of a test are over `details.maxMb` together (#1420) |
| `email_content_empty` / `email_content_too_long` / `email_content_too_complex` | 400 | The body of a campaign email has nothing to send / is over a limit / has too many or too deep elements (H52, #1420) |
| `campaign_delivery_changed` | 409 | Someone changed the delivery since it was read; `details.revision` is the current one (#1420) |
| `campaign_delivery_not_social` / `campaign_channel_unknown` / `campaign_forum_tag_unknown` / `campaign_mention_unknown` | 400 | A post or an alternative text in an email delivery / the social provider has no such channel, or the caller cannot see it / the channel is not a forum with those tags / it cannot notify one of those roles or people (#1420) |
| `discord_link_failed` | 400 | Discord did not confirm the account, the answer is not of the caller, or it took more than 15 minutes (H43, #1420) |
| `discord_roles_closed` | 409 | The edition gives no roles in Discord (H43, #1420) |
| `campaign_delivery_not_ready` / `campaign_delivery_not_approved` | 409 | `details.problems` lists what stops the delivery from going out, by file or by language of the email / only an approved one can go out (#1420) |
| `campaign_audience_people_forbidden` | 403 | Adding people by hand to an audience takes `campaigns:send` (#1420) |
| `campaign_audience_editions_forbidden` | 403 | An audience of a past edition takes `campaigns:past-editions` (H8, #2139) |
| `campaign_delivery_scheduled` | 409 | The delivery is scheduled; cancel the schedule to change it or send it by hand (#1420) |
| `campaign_delivery_sent` | 409 | The delivery started to go out and cannot change (#1420) |
| `campaign_schedule_past` / `campaign_schedule_too_far` | 400 | The time of a schedule is not in the future / is more than `details.maxDays` away (#1420) |
| `campaign_scheduled_send_not_found` / `campaign_send_not_scheduled` | 404/409 | No such scheduled send in this delivery / it started, failed or was canceled, `details.status` (#1420) |
| `campaign_schedule_missed` / `campaign_schedule_unauthorized` | in a scheduled send's `error` | It could not start within 15 minutes of its time / whoever scheduled it can no longer send campaigns (#1420) |
| `campaign_publication_not_found` / `campaign_publication_not_scheduled` / `campaign_publication_not_in_doubt` | 404/409/409 | No such publication of this delivery / it started or ended, `details.status` / nobody has to say how it ended, `details.status` (#1420) |
| `campaign_publication_risk` | 409 | Publishing it again can duplicate it; `details.risk` has to be repeated in `acceptedRisk` (#1420) |
| `campaign_publication_not_correctable` / `campaign_publication_corrected` / `campaign_publication_gone` | 409 | This post cannot be corrected / somebody else corrected it first / somebody deleted it on the network (#1420) |
| `campaign_publication_missed` / `campaign_publication_unauthorized` / `campaign_publication_declared_failed` / `social_channel_disconnected` / `social_content_rejected` / `social_payment_required` / `social_rate_limited` | in a publication's `error` | More than 15 minutes late / whoever chose its time lost the permission / a person said it was not published / why the provider or the network refused it (#1420) |
| `campaign_render_unavailable` / `campaign_render_failed` / `campaign_render_timeout` / `campaign_render_refused` | in a render's `error` | Waiting for the render worker / it broke / it took too long / the render worker did not accept the piece (#1420) |
| `social_provider_not_configured` / `social_provider_refused` | 503 | Social publishing: `details.variable` is not set / is refused by the provider or belongs to another environment (#1420) |
| `social_provider_unavailable` | 503 | The social provider is down, asks to wait or gave an unusable answer (#1420) |
| `helper_not_eligible`, `helpdesk_closed`, `help_request_*`, `topic_*`, `availability_*` | 400/403/409 | Help desk reasons (H61-H66); full table in [`help-desk-contract.md`](../help-desk-contract.md) |

Application response validation (`400`, "Response fails template validation")
returns `details.fieldReasons` (field key → `FIELD_ERROR_REASONS` value such as
`required`, `must_be_number`, `too_short`) next to the legacy `details.fields`
message map, which is kept unchanged for installed clients.

**Clients never show `message` (#1013).** Each reason a user can trigger has
copy in all three locales under `apiError_<reason>` in
`packages/shared/locales/*/common.json`. Web resolves it with
`apiErrorText(err, t, fallback)` (`apps/web/src/lib/api-error-text.ts`) and
mobile with the same helper in `apps/mobile/lib/api-error-reason.ts`: reason
copy first, then localized generic copy by status (401/403/429/5xx), then the
caller's own localized fallback. `showErrorToast` does the same for
`ApiError`s. `pnpm check:api-error-messages` (part of `pnpm lint`) rejects
`instanceof ApiError ? x.message` in UI code. When adding a reason a user can
trigger, add the `apiError_<reason>` entry in es/gl/en; the web test
`api-error-text.test.ts` fails if a shared reason lacks copy. The offline
scanner queue stores a failure code (`<reason>` or `http_<status>`/`network`)
rather than text and localizes it on display.

Existing English messages stay unchanged until the minimum supported mobile build reads reasons.
