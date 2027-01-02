# Help desk (H61-H67)

Participants ask for help, and mentors, company representatives and staff offer it. This document has the
rules; the routes are in `/documentation` and the shapes in `packages/shared/src/help-desk.ts`. Screens:
[web](../web/help-desk.md) and [mobile](../mobile/help-desk.md). Code: `apps/api/src/modules/helpdesk/`.

## Who can do what (H8)

| Capability | Roles that start with it | Allows |
|---|---|---|
| `helpdesk:offer` | Mentor, Sponsor, Organizer, Volunteer, Event Director | Own helper profile and hours, the inbox, taking and closing requests |
| `helpdesk:request` | Participant, Event Director | Asking for help and following it |
| `helpdesk:coverage` | Organizer, Hacker Experience, Event Director | Seeing the coverage (H67) |
| `helpdesk:manage` | Hacker Experience, Event Director | Renaming, merging and deleting categories, and the opening hours |

Any of the first three can browse the helpers.

**Who is a helper.** Whoever holds `helpdesk:offer`, or has an accepted or confirmed application to a form that
gives a role with it. The second case lets an accepted mentor prepare their profile before confirming, when they
do not have the role yet (H15, H61). It is checked on every read: someone who stops being a helper disappears from
the list, the notices and the coverage, and cannot take requests.

**Kind.** `sponsor` for whoever belongs to a company, `mentor` for whoever has or was accepted for the Mentor role
(`seed_key`, whatever its name now), and `staff` for the rest. It only groups people. The role shown is
`visibleRoleName`: the highest visible one, the same as on the badge.

## Helper profile (H61)

The profile of a helper is their public profile. `helper_profiles` only holds whether it is published and which requests
they want; the name, photo, headline and bio are never copied.

- Publishing is the consent to show the public profile to whoever can use the help desk, CV and photo included while
  their switches are on. It also turns on `directory_visible`. Unpublishing does not turn it off.
- Sharing the public profile does not publish a helper.
- Staff with `users:write` can change the categories, challenges and hours of someone, or unpublish them. They can never
  publish: 403 `helper_publish_own_consent`.
- A helper whose companies are all hidden is not listed.

### Which requests a helper wants

| Choice | Effect |
|---|---|
| No category | A generalist: any request matches |
| Some categories | Requests about any of them |
| `challengeIds` | Only requests about those challenges, in notices, inbox and claims. Any visible challenge, and the hidden ones of their own company, which nobody else sees in their profile (H45) |
| `ownChallengesOnly` (company representatives) | Every challenge of their company, also those added later. It wins over `challengeIds`. While the company has none, no requests arrive. It stops applying when they no longer represent a company |

### Hours (H62)

The hours say when a helper plans to be there and are only informative. Being inside the venue comes from the door scans
(H24), and neither changes the other.

- Up to 30 intervals of 24 hours at most, without overlaps, always replaced together.
- They stay between two dates of the event, `helpers_start_at` and `helpers_end_at`, set in
  [Event dates](./event-settings.md#event-dates). Each one left unset follows the hacking, or the event while the
  hacking has no dates. The same dates apply to mentors, companies and staff.
- When the dates of the event move, the editors cut or leave out what falls outside (`availabilityWithin`), because the API
  refuses the whole set for one wrong interval.

## Categories

`help_topics` is one catalogue for profiles, requests and every edition. Only helpers add to it, up to 20 an hour. An equivalent
name (case, accents, spaces) returns the one that exists. A new name is saved with a capital first letter, unless its first word already
has one ("iOS"); renaming keeps what was typed. Merging moves the profiles and requests to the one that stays
([merging values](./form-libraries.md#merging-values)), and only an unused category can be deleted.

"Other" is not a category: requests carry `other`, and its name is reserved in the three languages.

Whoever asks for help only sees the categories offered by a published helper who is inside the venue now.

## Asking for help (H64)

A request belongs to one person. There are no team requests, and teammates do not see each other's. Each person has one
active request at most, open or claimed: a unique index guarantees it when they press twice.

| Limit | Set in |
|---|---|
| Only people with access to the event. `eventAccessOnly: false` opens it to every account with `helpdesk:request` | `PUT /api/helpdesk/schedule` (`helpdesk:manage`) |
| Only inside the opening hours, up to 30 windows. Without any, it is always open | The same route |

Closed hours only refuse new requests (409 `helpdesk_closed`). Taking, editing, cancelling and closing the existing ones still
work.

**Editing** an open request sends it to the end of the queue, looks for helpers again and only notifies the new ones. A claim and
an edit at the same time take turns on the row: whoever arrives second gets 409 or the edited request.

## Who is notified (H65)

It is decided when the request is created and when it is edited, among the published helpers **inside the venue** who want that
challenge. Their hours do not count.

| Order | Case | Who | `routing` |
|---|---|---|---|
| 1 | The person prefers the company of a challenge, and someone from it is inside | Only those | `sponsor` |
| 2 | Without Other, and somebody matches a category or belongs to the company of the challenge | Those | `matched` |
| 3 | With Other, or nobody matches | Everyone in the group | `fallback` |
| 4 | Nobody is inside | Nobody, and nobody is told later | `none` |

The notice goes to the inbox and push, never by email. Every open request is in the inbox of the helpers who can take it, by order of
arrival (`queued_at`), also the ones nobody was told about.

## Taking a request (H66)

```text
open ──claim──▶ claimed ──resolve──▶ resolved
  ▲               │
  └───release─────┘
open / claimed ──cancel (requester)──▶ cancelled
```

| Step | Who | Rule |
|---|---|---|
| Claim | A published helper | Says "on my way" or "meet at" with a place. The row is locked, so one wins and the rest get 409 `help_request_already_claimed`. The winner's retry sends no second notice. Never one's own request |
| Release | Whoever claimed it | Back to open. The requester is told, and the helpers are not told again. It is also how to change the meeting |
| Resolve | Whoever claimed it, or the requester | Only from claimed. The other one is told |
| Cancel | The requester | It stays in the history. Whoever had claimed it is told |

A resolved request counts as a moment when both were inside the venue (H24, [logistics](../api/logistics.md)).

The requester's public profile is only shown to the helpers who were notified, to whoever claimed it and to `helpdesk:manage`, and only
while the requester shares it.

Audited: taking, releasing and resolving a request, publishing or hiding a profile, what staff change in one, the categories and the opening
hours. Not audited: a helper's own hours and categories, and what the requester does with their own request.

## Coverage (H67)

`GET /api/helpdesk/coverage` counts the published helpers with hours in each slot, by kind and category, and compares them now with who is
inside. It also lists the categories of open requests that nobody inside covers. It returns 500 slots at most: with the default range it
uses a longer step, and an explicit range over the limit answers 400.

## Realtime and notices

| Signal | Reaches | Carries |
|---|---|---|
| `helpdesk.request.changed` | The requester, the notified helpers and whoever claimed it, on their personal stream | `requestId` and `status` |
| `domain:helpdesk` | Anyone with a help desk capability | Nothing: read again |

Notices have the category `helpdesk` and carry `kind` and `requestId`, which is what clients use to open the request:

| `kind` | To |
|---|---|
| `request_created` | The notified helpers |
| `request_claimed`, `request_released` | The requester |
| `request_cancelled` | Whoever had claimed it |
| `request_resolved` | The other one of the two |

## Error codes

In `details.code`, with their text in `apiError_<code>`.

| Code | Status |
|---|---|
| `helper_not_eligible`, `helper_publish_own_consent` | 403 |
| `help_request_active` (`details.requestId` when known) | 409 |
| `helpdesk_closed` (`details.nextChangeAt`, or null) | 409 |
| `help_request_already_claimed`, `help_request_closed`, `help_request_not_claimable` (one's own), `help_request_not_claimer`, `help_request_not_claimed` | 409 |
| `topic_name_taken`, `topic_in_use` | 409 |
| `topic_reserved`, `topic_unknown` | 400 |
| `availability_overlap`, `availability_invalid`, `availability_before_window` | 400 |

## Editions and account removal

Profiles, hours, requests and opening windows belong to one edition: a helper publishes again each year. The catalogue of categories is
shared by all.

Removing an account (H54) deletes the helper profile and the notices received. Its requests lose their text, place and author, and are
cancelled if they were active. A request it had claimed goes back to open. The data export has the profiles and the requests.

`GET /api/helpdesk/projects` always answers an empty list. It stays because installed mobile builds ask for it before opening the form.
