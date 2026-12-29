# Idempotency

What happens when the same request arrives twice, and what each new route that writes has to do (#715).

## How it works

The client sends an `Idempotency-Key`, and `idempotencyGuard` (`lib/idempotency.ts`) remembers the answer
for that key, account and route.

| The key arrives again | Answer |
|---|---|
| With the same target and body | The first answer, with `idempotency-replayed: true`. The handler does not run, so nothing is written or announced again |
| With another target or body | `409 idempotency_payload_mismatch` |
| While the first one is running | `409 idempotency_in_flight` with `Retry-After`. After 30 s it counts as abandoned and runs again |
| After a 429 or a 5xx | It runs again: those answers are not kept |

The header is optional. Without it the request simply runs.

**The key stands for what the person wanted (#995).** `apiFetch` on web and mobile, and `apiUpload` on the
web, create it from the method, path and body, so screens do not have to. They keep it for 10 minutes if
there was no answer, or it was 408, 409, 425, 429 or 5xx. With any other answer, or a change in the body,
the next one is new. The scanner and a few flows, such as the profile photo or the imports, use their own;
the scanner changes it after each final rejection, because the old one would always return the same
([scanner](../mobile/scanner.md#sending-a-scan)).

The change, its audit entry and its messages go in one transaction. The realtime event goes after it and
can be lost, so clients always read the data again.

## Which routes need it

Ask what would happen if the handler ran twice:

| If it ran twice | Do | Examples |
|---|---|---|
| It would create something else, or repeat a message, an audit entry or an event | `idempotencyGuard` | Scans, queue actions, confirming a place, invitations, announcements, creating a project, a role or a form, editing a role or its permissions, issuing certificates, everything that writes in a campaign (except its text preview), the files and colors of the brand (#2138), linking a Discord account (H43) |
| It would leave the same thing | Nothing | Preferences, profiles, RSVPs, availability, reviews, marking as read |
| It would find the thing already done, before writing | Nothing | Deleting or restoring a role, deleting a form, withdrawing a link |
| A lock, a state or a single-use token already picks one winner | Nothing | Better Auth, accepting an invitation, submitting an application, phones registering a pass |

- Adding someone to a role looks repeatable, because the row already exists. It still carries the guard:
  running it again would repeat the audit entry, the automatic roles and the events.
- Uploads store the file under a name taken from the key, so a retry overwrites the same file.
- A Wallet alert also keeps the key in its own row, so a retry cannot spend the quota twice (H28).
- Campaigns also refuse a repeat with **another** key (#1420). A save, an approval or a second send, schedule
  or post of the same delivery answers 409, and asking again for a file that is pending or made returns the
  same one. The social provider gets one key for each attempt.

## Retention

`applications-expirer` deletes the keys (#994, H54):

| Key | Kept |
|---|---|
| With an answer | 7 days (`IDEMPOTENCY_RETENTION_DAYS`) |
| Without one | 1 day |

After that the same key runs again as a new request. That is why the scanner stops sending a saved scan
after 6 days (`SCANNER_REPLAY_MAX_AGE_DAYS`); the seventh covers clocks that are wrong.
