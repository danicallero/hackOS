# Audit trail (H53)

What `audit_log` records, what it leaves out, how long it stays and how to add an action. Every module
writes with `audit()` or `auditMany()` (`apps/api/src/lib/audit.ts`), **inside the transaction of the
change**. Histories such as `queue_history` are still the ones the modules work with; this one is for
people to read.

## What is recorded

What someone does to something that is not theirs: decisions, roles, accreditations, presence fixes,
passes, exports, deletions, settings, and any edit by staff of a person's data.

A person's own content is not recorded, such as their profile, their drafts or their help requests. The
current data already shows it. Two exceptions:

- **Their decisions about taking part**, because the organization acts on them: submitting, confirming or
  declining, and leaving the waitlist.
- **Their consent to share data**: showing the public profile, sharing the CV, appearing as a helper or
  mentor, and promotional email.

### What stays out

An entry has to help when somebody asks who decided, changed or saw something. These would only bury the
others:

| Not recorded | Where to look |
|---|---|
| What the screens of the venue show | On them |
| Reminders to a team already called | `queue_history` |
| Each team of a draw, a redraw or an emptied queue | A single entry for the queue, and `queue_history` |
| The first scorer of a room. Taking over from another is recorded | The evaluation |
| Automatic exits at the end of the event | `time_logs` |
| Adding a pass to a phone or refreshing it | `wallet_passes`, `wallet_operations` |
| Files a team uploads. Submitting is recorded | `project_files` |
| A value proposed for a question library. Curating it is recorded | The library |
| Saying two values are not duplicates, or naming a stand tag | The current data |
| Approving a translation without changing it | `translation_memory` |
| Preparing a campaign: creating, editing, uploading, rendering, and archiving designs or files. Approving, sending, canceling and deleting are recorded | The versions of the design, and the author of each file |
| The fixed PIN of the store review accounts | Nowhere |

`apps/api/test/audit-coverage.test.ts` fails if a route that writes neither reaches `audit()` nor appears
in its list of exceptions with a reason. It proves that a route can audit, not that all its branches do.

## What an entry keeps

| Data | Rule |
|---|---|
| Who | The session is what counts. An automatic job is `system`, with whoever started it in `initiated_by`. Links by email and Wallet devices belong to their account, with `actor_kind` `token` or `device` |
| About whom | `subject_user_id`, worked out in the database from the content. Removing an account uses it to find its entries |
| From where | `source`: `app`, `web`, `admin`, `system`, `device` or the kind of link |
| Request | A `request_id` shared by everything the same request did. Never its address, parameters or body |
| Change | `changed_fields`, and before and after |

**Private content is not copied** (`lib/audit-payload.ts`). States, figures, dates, ids, emails and badge
codes are kept, because they are the evidence. Free text, answers, notes, names and secrets become
`[private]`, without a hash. A field of type `enum` keeps its value, because it comes from a fixed list.
Public content of the event, such as the programme or an announcement for everybody, is kept as it is.
Reading applies the same rule again, so old entries follow it too.

- If the snapshots do not show what changed, pass `changedFields`.
- An entry about nobody on purpose passes `ip: null` and `userAgent: null`.
- **The same before and after does not mean that nothing changed.** Some entries keep a summary, such as
  `hasPhoto`.

### Campaigns (#1420)

An entry never copies what may not be public yet. It keeps the campaign, the status and:

| About | Also keeps | Never |
|---|---|---|
| `campaign` | | Its name or objective |
| `campaign_piece` | The number of its last version | Its name or content |
| `campaign_asset` | Its kind | The file name |
| `campaign_delivery` | Kind, revision, ids of the files, languages changed, and whether the approver confirmed a result that was not public | Its name or text, or the addresses of a test |
| A send or its list of recipients | Numbers, and why it stopped | Who receives it |
| A scheduled send | Time, zone, number of recipients, and why it was canceled or failed | |
| A publication | Its id, its schedule and why it ended | What the provider said |

A spam complaint and an address that bounces for good are recorded on the person, as done by the system.
Neither says which email it was.

### Editing many times

Forms that save by themselves would leave hundreds of entries, so these join into one:

| Saves | They join while |
|---|---|
| Reviews of an application | It is the same person, response and `edit_session_id`, up to 30 minutes |
| Staff edits of a project draft, a judging result, a helper's hours or the opening hours of the help desk | Less than 2 minutes pass between them, up to 30 in total |

The entry keeps the first "before" and the last "after". Decisions, state changes and permissions never
join.

## Entries cannot be rewritten

The database refuses to change what an entry says, who did it or when, and refuses to delete it. It only
allows joining the saves of one edit within 35 minutes, and clearing the person, the IP, the device or the
request.

Only two things pass, each in its own transaction: removing an account, with `hackos.audit_erasure`, and a
migration that explains why. A migration that rewrites entries disables `h53_protect_audit_entry`; one
that deletes them uses `hackos.audit_erasure`.

## What is kept, and for how long

| What | Until when |
|---|---|
| IP and device | 90 days (`AUDIT_ORIGIN_DAYS`). The rest of the entry stays |
| What someone did to others, once their account is removed | It stays as done by "someone who is no longer in hackOS", without the person, reason, request, IP or device. If the content has their id, email, national ID or any part of their name, it is deleted |
| What is about a removed account | It is deleted, whoever did it |
| What they did about their own place, such as accepting an invitation or leaving a project | It is deleted. If its entry has no subject, add it to `OWN_ACTIONS` in `account-removal/audit-trace.ts` |
| Demo accounts | Nothing |

## Adding an action

Each entry reads as a sentence: "Ana López quitó a Pau Ruiz del rol Organizer". It is the title of its
page and the text in the lists. Everything is in `packages/shared`:

1. Add the pair of thing and action to `src/audit-events.ts`. Without it `audit()` does not compile.
2. Write its sentence in the three `locales/*/audit.json`. It has to say everything; if a piece is
   missing, record it where the action happens.
3. If it stores a new field, add it to `src/audit-fields.ts` with its type and name.

What follows the sentence says what changed, with its values when they are short: a list says what came in
and what went out. So store the values, never how many there were. The name of a field is left out when the
sentence already has it, and a creation is not followed by the names of its private fields. A sentence that
quotes a value takes it from `QUOTED_FIELD` (`src/audit-sentence.ts`) and needs another one in `bare`, for
the entries that did not record it.

`src/audit-about.ts` finds the names a sentence uses. `audit-sentence.test.ts` builds them all in the
three languages, and fails if an id or a code is left or if nothing is named (`NAMELESS` has the
exceptions). An action that reads differently depending on what was done uses `AUDIT_CASES`.

**To stop recording one**, move it to `RETIRED_AUDIT_EVENTS`. Its old entries are still read, and the
previous release can still write it during a deployment.

## Reading it

`GET /api/audit` and `/api/audit/:id` need `audit:read`. **Reading the trail opens nothing else**: a name
only links to its page if the reader can open it.

- `names` carries the current names. Someone who left has none, a project is hidden without
  `projects:read`, and an announcement for some people is hidden from everybody.
- `sensitive` leaves only permissions, exports, deletions, privacy and editions.
- `about=role:3` gives the history of one thing, by the id of the entry (`AUDIT_HISTORIES`). So what a
  decision did to an application is in the application, not in its form. The pages of roles, rooms, queues,
  projects, forms, applications and settings show it folded at the end.
- `POST /api/audit/export` gives the latest 5,000 that match, and is audited. The CSV has no IP, device,
  ids or contents.
- The list joins consecutive entries that only differ in the person: "añadió a Pau, Marta y 3 más".
