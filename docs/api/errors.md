# API: errors

What an error of the API looks like and how clients turn it into text. Part of the
[API reference](README.md).

```json
{ "error": { "code": "conflict", "message": "...", "details": { "code": "team_member_busy" } } }
```

| Field | Use |
|---|---|
| `code` | The class of the failure, from the table below |
| `details.code` | The reason, when a client has to tell two failures of the same class apart (#996) |
| `message` | English, for developers. It can change at any time: never compare it and never show it |

## Classes

Handlers throw a subclass of `AppError` (`runtime/errors.ts`) and `lib/error-handler.ts` answers.

| Class | Status | `code` |
|---|---|---|
| `BadRequestError` | 400 | `bad_request` |
| `UnauthorizedError` | 401 | `unauthorized` |
| `ForbiddenError` | 403 | `forbidden` |
| `NotFoundError` | 404 | `not_found` |
| `ConflictError` | 409 | `conflict` |
| `EditionClosedError` | 409 | `edition_closed`: a write in a closed edition |
| `FileTooLargeError` | 413 | `payload_too_large`, with the limit in `details.maxMb` |
| `UpgradeRequiredError` | 426 | `upgrade_required`: the installed app is too old (#999) |
| `TooManyRequestsError` | 429 | `too_many_requests`, with `Retry-After` |
| `ServiceUnavailableError` | 503 | `service_unavailable`: something it depends on is missing or not configured |
| `MaintenanceError` | 503 | `maintenance_in_progress`: a restore or a planned stop (#539) |

- What Fastify rejects before the handler, such as malformed JSON, keeps its 4xx and never becomes a 500.
- An empty body sent as `application/json` counts as no body. A route that needs one still answers 400.
- `badge_revoked` and `ticket_revoked` also come as the top-level `code`, for apps already installed.
- Uploads are limited to 5 MB, except the videos of a campaign, 100 MB (#1420). The `max_file_size_mb` of a form field can only lower it.

## Reasons

They live in `packages/shared/src/error-reasons.ts` (`ERROR_REASONS`), each with its status and meaning.
The API, the web and the app import them from there.

A rejected form answers 400 with `details.fieldReasons`: for each field, a value of
`FIELD_ERROR_REASONS` such as `required` or `too_short`. Applications and projects share that validation
(`lib/form-validation.ts`). `details.fields`, with English text, stays for installed apps.

**To add one that a person can cause:**

1. Add it to `ERROR_REASONS`.
2. Add `apiError_<reason>` in `es`, `gl` and `en` to `packages/shared/locales/*/common.json`.
   `api-error-text.test.ts` fails without it.

## On screen (#1013)

`apiErrorText(err, t, fallback)` on the web, and its twin in `apps/mobile/lib/api-error-reason.ts`, look
for the text of the reason, then for one of the status (401, 403, 429, 5xx), then use the caller's own.
`pnpm check:api-error-messages` rejects showing `message`. The scanner's offline queue stores the reason
and translates it when it shows it.

## Without a database connection

If a connection drops while it is being opened, it is opened again up to three times (`db/pool.ts`).
Nothing is repeated, because no query was sent. If none opens in time the answer is 503 with
`Retry-After`, also on the sign-in routes. A connection lost during a query answers 500, because nobody
knows whether it had effect.
