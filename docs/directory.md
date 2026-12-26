# Public profile (#934, #935)

An opt-in public profile that an attendee shares with the people who scan
their badge: name, photo, an optional headline, bio, location note, links and
CV and, if they choose, their projects and their challenges. Published helper profiles are separately browsable at the [help desk](./help-desk-web.md) (H61–H67); that projection exposes help information and creates no scan contact. There is no
general browsable people directory: the product owner retired it on #935 ("al final
queremos que sea dinámico"), so a person enters someone's event diary only by
a scan ([`diary.md`](./diary.md)), and only then can that attendee read their
profile. A scan is mutual: if the scanner also shares a profile, the scanned
person's diary gets the scanner too (one scan, both contacts); a scanner who
shares nothing saves the person one-way, and stands are always one-way
([`diary.md`](./diary.md), Mutual scan). The module and routes keep their `directory` names. There is no Hxx
story; code and commits reference `#934` and `#935`.

People manage their public profile (opt-in, surname/photo/project/GitHub, headline,
location note, bio, links and CV) from My profile
(`/settings/profile`); there is no separate settings page. The account photo
is uploaded at the top of the Personal details section of the Account tab, because it
is the account's photo everywhere, not only on the public profile; the Public profile tab offers the same upload at its top. The mobile app
edits the same photo from the Account avatar and the networking profile editor
(`docs/mobile/profiles.md`).

**A photo added from the public profile is shown on it.** Adding or replacing the
photo in the public profile editor (web tab, web onboarding step, mobile networking
profile) sends `POST /api/me/photo?showOnProfile=true`, which turns on `show_photo` in
the upload's own transaction. The switch is therefore stored with the photo, not left
in the draft: leaving without saving keeps both, and a cancelled or failed upload
changes neither. Other unsaved edits stay a draft, and Save waits for the upload.
Uploads from anywhere else (Account, personal details, the share step, staff) and
removals leave the switch alone, and nothing here touches `directory_visible`:
sharing the profile stays its own consent.

The "Public profile" section (`components/profile/public-profile-card.tsx`)
shows only the opt-in switch ("Share my profile"), with one line saying that
who sees the profile and how the person shows on the public event screens (below), until the person opts in; then it reveals the surname, photo and project switches, the
headline ("What you study or do") and location note ("Where to find you during the event", with one line saying it is optional and who it is for; readers' label is "Where to find this person"), the bio (with a character count), up to six links
(type + address rows; adding an empty row keeps it in the editor even before any other edit, but empty rows are not saved), the linked GitHub account as a matching link row with its own profile-visibility switch, and the CV. Hiding that link does not unlink the account.
There is no preview card. While the opt-in is off the fields stay in view,
disabled, so people see what sharing would show; they neither
enable Save nor get published: switching it off saves the stored text and
toggles unchanged. Fields are locked while a save is in flight, and each
change set saves with one `Idempotency-Key`.

**Disclosure and the TV exception.** The profile stays visible only to people
who scan the badge, but the public TV connections graph is a documented
exception to "private" (#934, #935): while `directory_visible` is true, the owner
appears as a dot with their connections (people and company, including sponsor
scans) on public event screens, and by name (surname per `show_surname`) when among
the nine most connected people of their group. People who do not share
do not appear at all: no anonymous dot and no line to or from them. There is no
separate switch; sharing is the only control. That display and its data are public
and can be photographed or copied; turning sharing off removes the person and all
their connections on the next refresh, but cannot retract copies. The sharing
copy on web and mobile and the onboarding step describe what the screen draws: a dot
in the connections graph that grows with the people and companies met, lines to them,
and possibly the name, most likely for well-connected people. The public
`GET /api/tv/connections` payload carries only the names the display can draw
([`tv-screens.md`](./tv-screens.md)). The copy must keep saying, before the opt-in, that the
person is on public screens, that the name may show, that the screens can be photographed
and that turning sharing off removes them; it never promises a name stays hidden, because
who is named changes with the connections. The privacy policy, section 3.4, says the same
in full. People who already share newly appear publicly, so an announcement to
existing users is needed before launch; it is not built here. Organizer privacy
review is required before launch.

The CV file saves on its own (upload, replace, remove), like the photo; the
"Share CV" switch appears once a CV exists and is part of the form. Removing
the CV also stops sharing it. A CV taken from the person's application (see
below) shows its file name and "From your application" with no upload,
replace or remove controls; the share switch still works. Link addresses are typed as text, not a native
URL input, so a bare host like `github.com/ana` is accepted and the API adds
`https://`.

The section does not subscribe to the `directory` topic, which fires for any
attendee's write and would make every open My profile refetch. It refetches
after its own `PUT` (the response replaces the state, and a `GET` that started
before the save is discarded), when the session's name, surname or photo
changes (edited in the same page), on `user.session.changed` over the personal
stream the shell already holds (event access changes), and when the tab
regains focus after a while. A 403 (no event access) hides the
section; any other load failure shows an inline error with Retry, not a toast.

Module: `apps/api/src/modules/directory/` (the photo routes live in
`account/routes/photo.ts`; shared storage helpers in `lib/profile-files.ts`).
Tests: `apps/api/test/directory/api.test.ts` and
`apps/api/test/directory/profile-files.test.ts`.

## Mentor profile (HackUDC 2027 onboarding)

A person who holds the effective `helpdesk:offer` capability (the wildcard counts;
no role, attendance kind or networking opt-in is needed) may keep a mentor
profile: a published flag plus expertise values for the current `event_key`.
Bio, headline, photo and links stay in the public profile; there is no second copy.

| Route | Access | Behavior |
|---|---|---|
| `GET/PUT /api/me/mentor-profile` | authenticated | `{ eligible, published, expertise: {id,label}[] }`; PUT takes `{ published }` |
| `GET/PUT /api/users/:id/mentor-profile` | `users:read` / `users:write` | same shape, audited with source `admin` |

- `expertise` is the person's help desk categories (`helper_topics`, edited with
  `PUT /api/me/helper-profile`): one catalog, curated in Libraries › Categories.
  The former mentor expertise library was retired (migration `0804`).
- Without the capability PUT answers 403 `details.code: mentor_profile_not_eligible`.
  Stored data is never deleted: it is neither listed nor offered while ineligible and
  returns unchanged when the capability does.
- `GET /api/directory/:userId` carries `mentor: { expertise: string[] }` only while the
  profile is published and its owner still eligible. Publishing is independent of the
  networking opt-in: with the opt-in off a scanner receives only the name (surname
  initial) and the expertise, 404 when nothing is published.
- Audit `mentor_profile.updated` records changed field names only, never expertise text.

Tests: `apps/api/test/directory/mentor-profile.test.ts`.

## Mobile and the confirmation invite

The mobile app edits the same profile from Account ("Edit networking profile",
see [`mobile/profiles.md`](./mobile/profiles.md)): it opens on the `preview` card exactly as
scanners see it, with the opt-in switch always available, and a pencil edits it
in place (headline, location note, bio, and an eye on the surname, photo,
project and CV that greys what is hidden). Social links are edited in place too (type and address, up to six; empty rows are omitted on save). GitHub remains managed by the linked account. The CV follows
the same source rules: an application CV is read-only; without one the phone
can upload (PDF, 5 MB), replace and remove the CV through
`POST`/`DELETE /api/me/public-profile/cv`, and the eye toggles `shareCv`.

On web, confirming a spot (H15) or creating an invited account (H9/H10)
leads to a second onboarding step for the personal networking profile. Invited
accounts sign in after creation; a failed sign-in retains the existing login
recovery. The authenticated shell shows the step once event access is granted.
The signed-in applicant can also open onboarding from the confirmation page
after confirming via the email link.

The step first explains networking during the event and badge-scan visibility and
asks, with what each answer means: set up the profile, do not create one, or be
reminded later. Setting it up reuses the profile editor (photo, sharing choices,
bio, links and CV); its last button saves the fields and the sharing consent in
one action. Declining keeps the profile hidden without saving the unsaved public
fields; the reminder writes neither choice. There is no manual Share my profile
switch in onboarding. Reopening a published profile goes straight to its fields.
My profile settings retain the sharing switch for later changes.
Onboarding never offers a CV upload, replacement or removal. If a submitted
application supplies a CV (for a participant or any other applicant), it appears
read-only with the optional Share CV switch. Without an application CV, that
section is omitted.
Sharing starts off. Saving either visibility choice sends `completeOnboarding`
and persists `onboarding_completed_at` independently of sharing consent. A hidden
choice does not set `consented_at`. Deferring leaves the server state untouched
and suppresses the step in the current browser session, including reloads;
successful sign-in or sign-out clears that deferral. Existing profiles that were
previously shared are backfilled as complete. Ordinary applicants without event
access never see this step. The mobile onboarding asks the same one question per page
([`mobile/account.md`](mobile/account.md), "Onboarding journey"). The mobile wallet retains its smaller profile invite.

## Model

`user_public_profiles` (migrations `0101_public_profile.sql` and
`0102_public_profile_extended.sql`) is 1:1 with `users`. Identity data,
including the account photo, stays in `users` and is projected, never copied.

| Column | Default | Meaning |
| --- | --- | --- |
| `directory_visible` | `false` | Explicit opt-in. No row means not visible. |
| `show_surname` | `false` | Full surname instead of its initial. |
| `show_photo` | `false` | Expose the account photo (`users.photo_key`). |
| `show_project` | `true` | Expose the project and its challenges. |
| `show_github` | `true` | Expose the linked GitHub account URL; hiding it does not unlink the account. |
| `headline` | `NULL` | Free text, ≤80 characters. |
| `location_note` | `NULL` | Free text written by the person so people they met can find them during the event (for example "Table 12, next to the cafeteria"), ≤60 characters. There is no staff-assigned seating and presence (`time_logs`) is never exposed. |
| `bio` | `NULL` | Free text, ≤500 characters; line breaks kept, other control characters rejected. |
| `socials` | `[]` | Up to 6 distinct `{kind, url}`; `kind` is `linkedin`, `x`, `instagram`, `website` or `other`; a submitted `github` entry is dropped, because the GitHub link is the member's linked GitHub account (`POST /api/me/github/authorize`). Readers see `https://github.com/<login>` appended to the stored links only while the account is linked and `show_github` is true. `url` must be https (a bare host gets `https://`; credentials and hosts without a dot are rejected) and is stored in the parsed URL's canonical form. |
| `share_cv` | `false` | Readers may download the CV. Requires an uploaded or application CV (400 otherwise); removing the CV clears it. |
| `cv_key`, `cv_filename`, `cv_uploaded_at` | `NULL` | The private CV object, its sanitized original name and upload time; all set or all null. |
| `onboarding_completed_at` | `NULL` | Explicit completion or opt-out of the web profile step (migration `0104`); separate from sharing consent. |
| `consented_at` | `NULL` | Stamped on every hidden→visible transition; required while visible. |

Text is trimmed, empty text becomes `NULL`, and control characters are
rejected. `PUT` may omit `bio`, `socials` and `shareCv` to
keep their stored values.

### Account photo and CV storage

Both files live in private object storage under `profiles/<user id>/`
(`photo/<op>.<png|jpg|webp>` and `cv/<op>.pdf`), a prefix the bucket never
exposes anonymously (only `enterprises/` is public). `<op>` is derived from
the upload's `Idempotency-Key`, so a retried upload addresses the same
object. The type is sniffed from the bytes (PNG/JPEG/WebP signatures, `%PDF-`)
and the declared type is ignored; photos and CVs are capped at 5 MB. Web and
mobile compress a larger photo on the device to fit the cap instead of
refusing it; photos stored before the cap was enforced stay as they are.
Empty and unsupported files are explicit 400s; an oversize file is a 413 `file_too_large`. The object is written
while the owner's `users` row is locked, the same lock H54 removal takes, and
a replaced or removed object is deleted after the row commits.

User staff (`users:write`) can replace or remove someone else's photo from the
user detail page (`POST`/`DELETE /api/users/:id/photo`). The same storage
rules and locks apply; the audit row records the staff actor with source
`admin`, and the synthetic review-account boundary of every user edit applies
(H8).

`users.photo_key` replaces the old free URL in `users.image`, which hackOS no
longer reads or writes (`PATCH /api/me` refuses `image`). Every `image` field
the API returns (`/api/me`, `/api/users/:id`) and every `photoUrl` is the
authenticated route `/api/users/<id>/photo?v=<op prefix>`; the web prefixes it
with the API origin (`apiAssetUrl` in `apps/web/src/lib/directory.ts`) so the
session cookie travels with the image request.

Lists of people (company members, RSVPs, dietary entries, the logistics people
finder, speaker pickers) attach it with `withPhotoUrls` / `readablePhotoUrls`
(`directory/photo-links.ts`). They return `null` for a photo this reader could
not open, so a list never reveals that a private photo exists.

Besides the owner, staff and readers who saved the person, any signed-in user may read a
shared photo (`show_photo` on a visible profile) while the person speaks at a shown,
participant-visible schedule item or represents a visible company (H44, H48): that is
what lets the schedule and company pages show an avatar (`photoPublishedOnPublicSurface`).
The profile card follows the same rule (`profilePublishedOnPublicSurface`, below).

### CV from the application

The profile picks the CV up from the application automatically. Application
file fields are defined per form, so the field is found in this order: the
file question the organizer marked as the profile CV (`profile_cv: true` in
the template, H11; the form builder's "Use as profile CV" switch, at most one
per form) and, with no mark needed, a file question whose key or label names a
CV (whole word `cv`, `curriculum`/`currículum`/`currículo`, `resume`/`résumé`;
other file questions such as ID documents are never taken). When the person
has a submitted (non-draft) response to such a form, and the stored upload is
a PDF under that response's own `uploads/<application>/<user>/` prefix, the
most recently submitted one (a marked field before a name match) is their
profile CV:

- it wins over any CV they uploaded on the profile, which stays stored but
  unused; `GET /api/me/public-profile` reports `cv.source: "application"`
  (`"upload"` otherwise) with the submission time as `uploadedAt`;
- `POST` and `DELETE /api/me/public-profile/cv` answer 409 while it exists;
- `shareCv` can be turned on without an upload. Sharing with the people who
  scanned them stays the person's own consent: the H56 sponsor consent does not
  imply it;
- both CV download routes stream the application object, named after the
  uploaded file. Removing the field from the form, or a non-PDF upload, falls
  back to the profile upload.

Application objects are removed with the application responses on H54
removal, like any other upload.

## What a reader sees

A reader is an attendee who saved the person in their diary by scanning their
badge or ticket. Without a scan, any attendee with event access may also read
the card of an opted-in person (`directory_visible`) who
speaks at a shown, published, participant-audience schedule item or is a member
of a visible, non-synthetic company (H44, H48): the people the schedule and
company pages already show. Opened this way the card carries no `cvUrl` and
the CV route answers 404: the CV stays scan-only. Nobody else is readable
unsaved, and no field is added by this rule.

`DirectoryEntry` is the complete list of exposed fields:

| Field | Source | Condition |
| --- | --- | --- |
| `userId` | `users.id` | always |
| `displayName` | `name` + surname initial, or full surname | always |
| `photoUrl` | `/api/users/:id/photo?v=…` for `users.photo_key` | `show_photo` and a photo exists |
| `headline`, `bio`, `locationNote` | profile | when set |
| `roleName` | name of the person's highest visible role (`roles.is_visible`, H8), the same one a badge shows | always (`null` without a visible role) |
| `socials[]` `{kind, url}` | profile, plus the linked GitHub account | always (may be empty); the GitHub entry requires `show_github` and a linked account |
| `cvUrl` | `/api/directory/:userId/cv` (the owner's preview: `/api/me/public-profile/cv`) | `share_cv` and a CV exists |
| `projects[]` `{kind, id, name}` | every active `submissions` → `repos` (`kind: "project"`), then every active, unlinked `planned_work_groups` membership (`kind: "workGroup"`), each by id | `show_project` |
| `project` | deprecated: the first of `projects` (or `null`), kept for app builds that predate the list | `show_project` |
| `challenges[]` `{id, name}` | published, non-test challenges of any of those projects (`queue_entries`) or groups (`planned_work_group_challenges`) | `show_project` |
| `activities[]` `{id, title, startsAt, endsAt, location, locationI18n}` | shown schedule items the person speaks at (`schedule_speakers`, H48), by start time; only items visible to the participant audience with a due `publishAt` | always (`[]` when none) |
| `enterprises[]` `{id, name, logoUrl, logoNegativeUrl}` | every visible, non-synthetic company the person is a sponsor member of (`sponsors`, H44; a person can have several rows), oldest membership first, once each | always (`[]` when none) |
| `helpTopics[]` `{id, name}` | the person's help desk categories (`helper_topics`, H61; [`help-desk.md`](./help-desk.md)) | their helper profile is published (`[]` otherwise) |

The public profile and scanned person record show all `projects[]` entries
together under Projects. `kind` distinguishes link behavior, not a separate
visible category.

Nothing else leaves the module: no email, DNI, badge, intolerances,
university, size, application state, roles or capabilities, presence, test
flag, teammates or storage keys (the CV download names the file as uploaded).
Project names may appear while its other members stay hidden; members are
never listed.

A profile is shared only while it is visible, the person is in
`user_event_access` (active, not anonymized, an event-access role) and is not
a test account. The same rule decides whether a scan saves the person
(`profile_not_shared` otherwise) and whether a saved entry shows its card.

## Default avatars (#934, H55)

People without an available photo use the original HackUDC mascots. Both clients
call `mascotAvatarChoice(userId)` from `@hackos/shared/mascot-avatars`: two salted
32-bit FNV-1a hashes independently select one of 31 transparent square compositions
and one of six background colors. Numeric and string forms of the same id agree;
renaming, refresh, session and platform do not change the result. Nothing is saved,
no API field changes, and no identity is sent to an image service. Components with
no known user id fall back to a normalized display-name seed; real person data
passes its user id. Missing/hidden person records keep the generic unavailable state.

`packages/shared/assets/avatars/` contains the transparent 384 px PNGs (256-color palette); backgrounds
are applied by the UI or share-image canvas, and circular masks belong to the avatar
component. `assets/mascots/` retains the supplied original PNGs. Rebuild compositions
with `python3 scripts/generate-mascot-avatars.py` (Pillow): crop/scale/mirror/rotate
existing pixels only, with no generative artwork. The gull and shell top variants
rotate 180° to look down from the upper edge; the shell sits slightly lower to
balance its visual center. Crab, shell and shrimp lean 12° into the frame when they
peek in from a side. The shrimp is drawn 1.3 times larger and turns 32°, so it points down
and inward, also from the top left corner. Real photos take priority;
failed or still-loading private photos show the same mascot. The photo editor's
remove action and visibility switches still refer only to an uploaded photo.
The onboarding social-sharing card uses the same user-id selection and background
when its photo is absent or fails to load.

## Access

| Route | Guard |
| --- | --- |
| `GET /api/me/public-profile` | authenticated + event access |
| `PUT /api/me/public-profile` | authenticated + event access, `Idempotency-Key` |
| `GET /api/directory/:userId` | event access + the person is in the caller's diary (#935) |
| `GET /api/directory/:userId/cv` | readers who saved the person only (not the speaker/representative rule); visible profile with `share_cv`. Also help desk readers (`helpdesk:request`/`offer`/`coverage`) for a published helper with `share_cv`, no scan needed (H61, H63) |
| `POST /api/me/public-profile/cv` | authenticated + event access, multipart, `Idempotency-Key` |
| `DELETE /api/me/public-profile/cv` | authenticated + event access, `Idempotency-Key` |
| `GET /api/me/public-profile/cv` | authenticated (own CV, shared or not) |
| `POST /api/me/photo` | authenticated, multipart, `Idempotency-Key`; `?showOnProfile=true` also needs event access |
| `DELETE /api/me/photo` | authenticated, `Idempotency-Key` |
| `POST /api/users/:id/photo` | `users:write`, multipart, `Idempotency-Key` |
| `DELETE /api/users/:id/photo` | `users:write`, `Idempotency-Key` |
| `GET /api/users/:id/photo` | the person; or `users:read`; or a logistics-capability holder (scanner roster, any photo); or event access + the person is in the caller's diary, while their profile is shared with `show_photo` |
| `DELETE /api/users/:id/public-profile` | `users:write` (moderation), `Idempotency-Key` |

No capability grants directory browsing. Staff may read profiles through
user management as described below. The former `directory:read` grants are
retired history and are absent from the current baseline and seeded roles.
Admins (`*`) and user staff get no browsing shortcut: `users:read` reaches
photos for user management, and logistics-capability holders can fetch every
account photo for scanner rosters, independent of `show_photo`. The route schemas in
`/documentation` are the request and response reference.

- There is no listing route and no save-by-id route; people are added to a
  diary only by `POST /api/me/diary/scan`.
- `GET /api/directory/:userId` answers 404 for missing, hidden and unsaved
  people alike (unsaved speakers and company representatives excepted), so visibility cannot be probed.
- `GET /api/me/public-profile` returns the settings plus `preview`, the entry
  as readers would see it if visible.
- `GET /api/directory/:userId/cv` and `GET /api/users/:id/photo` answer the
  same 404 for a hidden profile, an unshared or missing file and (photo) a
  reader without access, so neither visibility nor the file's existence can be
  probed. Files stream through the API with `x-content-type-options: nosniff`;
  photos are cached privately for 5 minutes (a switch turned off can take that
  long to disappear from a reader's browser), CVs are `private, no-store`.
- Moderation hides the profile, clears its headline, location note, bio and
  links and stops sharing the CV (the file stays the owner's); the person may
  opt in again.

## Web

`/people` (`apps/web/src/app/(app)/people/`) is the event diary (#935,
[`diary.md`](./diary.md)), with People and Companies tabs only; there is no
directory tab.

`/people/<userId>` (`people/[userId]/person-detail.tsx`) reads
`GET /api/directory/:userId`: a header with the photo, name, headline and a
"View CV" action when shared, the bio, then hairline rows for links (the
address stays visible next to the icon; links open with
`rel="noopener noreferrer nofollow ugc"`), where to find the person, project
and challenges. Empty rows are omitted. A 404 (hidden or missing) shows
"Person not found"; other failures keep an inline error with Retry. It
refetches on `domain.changed` for the `directory` topic. Only attendees who
saved the person, or who is a shown speaker or company representative, may
open it; the API answers the same 404 to anyone else. A person opened without
a diary entry shows no CV row, favorite star, note or remove action: those
need the reader's diary entry.

The web reader follows the mobile profile card: a large centered avatar and name,
then presence, headline, location and social/CV actions. The bio and identity
links share the About section; company, talk, helper, project and challenge
sections follow in reading order. A published helper's role stays in the
properties panel. Company rows use the dark logo variant on dark backgrounds,
including the helper affiliation row. Back links follow the shared in-app
history stack, so profiles and companies return to their actual origin. Company
representative links also carry `?company=<id>` as the fallback for a new tab or
refresh (including error states); otherwise direct profile visits return to Contacts.

Every CV link on the web (the person page, the owner's file name and the
"View CV" link of the My profile preview) opens the shared viewer
(`components/profile/cv-viewer.tsx`) instead of a new tab. It fetches the CV
route as a blob with the session cookie, shows it from an object URL in an
`<iframe>` (the browser's own PDF viewer) and revokes the URL when it closes.
The dialog is wide and nearly full height on desktop and full screen on
phones; its header offers Download, named after the original file through
`content-disposition` (which the API exposes to the web origin for this), and
Open in new tab on the API route. Loading shows a page-shaped skeleton; a 404
shows "Person not found" (the owner's routes: "No file uploaded."), and other
failures an inline error with Retry. Browsers without an inline PDF viewer
(`navigator.pdfViewerEnabled === false`, such as Chrome on Android) get the
file name and a Download button instead.

## Writes, audit and concurrency

`PUT` locks the `users` row `FOR NO KEY UPDATE` (which also serializes the
first write, when no profile row exists yet), refuses removal-pending accounts
with 409 and non-attendees with 403, then upserts. An owner `PUT` with
`completeOnboarding: true` stamps completion once, under the
same lock, including when every sharing setting stays hidden.
A `PUT` that repeats the stored settings (or the hidden defaults, without a row),
and does not newly complete onboarding, writes nothing and broadcasts nothing.
A staff `PUT`, and an owner `PUT` that changes `directoryVisible` or `shareCv`
(consent), writes one `audit_log` row (`public_profile.updated`) in the same
transaction, recording the changed field names and visibility before/after but
never the free text or links; the owner's other edits are not audit events
(see `audit-trail.md`). A CV upload is not audited; a removal by staff, or by the
owner while it was shared, writes the same action with `changedFields: ["cv"]`
(plus `shareCv` when it stops sharing), never the file name. Staff photo uploads
and removals write `user.photo_updated` / `user.photo_removed` on the `user`
entity with only `hasPhoto` before/after; the owner's own are not audited. Moderation writes
`public_profile.moderated` with the staff reason and answers 409 for an account
being removed.

Moderation (`PUT /api/users/:id/public-profile`, `users:write`) may stop sharing
but never start it: turning `directoryVisible` on answers 409
`profile_consent_required`. Staff stopping sharing also removes the person from the
public TV graph. Removal-pending accounts are refused (owner
404 at the caller gate, 409 in the service; staff 409).

A card's challenges exclude canceled and disqualified queue entries.

## Realtime and caching

There is no server read cache (see `architecture.md`). The generic mutation
hook emits the payload-free `domain.changed` on the `directory` topic
(`domain:directory` scope: event access, since every attendee owns a profile
preview and a diary of saved cards), so open views refetch without receiving
personal data over SSE.
It fires after a successful profile `PUT` that changed something, CV writes,
moderation, and writes owned by other domains that change a card
(`directoryMutationForPath`): `/api/me`, `/api/me/photo` and `/api/users/:id`
(name, surname, photo, removal), project membership, and challenge
publication, visibility or title. Event-access (role) changes and queue
status changes are not mapped; open views pick them up when refocused.

## Account removal (H54)

Deleting a user cascades to the profile. Anonymization deletes the row in the
removal transaction (`scrubRelationships`), and the
`h54_require_active_user_reference` trigger rejects any write for a pending or
anonymized account. Removal's storage phase deletes the whole
`profiles/<user id>/` prefix (photo, CV and any object a failed replacement
left behind) before the final transaction, and is retried like the other
storage cleanup; the keys disappear with the `users`/profile rows (a
review-fixture reset clears `photo_key`). Uploads refuse removal-pending
accounts with 409.

The profile row (with `consented_at`, bio, links, `share_cv` and the CV's file
name and upload time) is part of the personal export bundle (`publicProfile`,
`null` without a row), and `subject.photo` records the photo's type and upload
time; both files stay downloadable by their owner through the routes above.

## User-management profile moderation (#935, H8, H53)

The user detail page includes a Public profile tab. `users:read` can see the
stored profile and its reader preview even when sharing is off, with the CV
available independently of its sharing switch. `users:write` can edit the
profile's text, links and display switches, stop sharing, remove the account
photo and delete an uploaded profile CV. Each moderation action requires
confirmation; unsaved text survives file removal. Staff cannot turn sharing
back on: that consent belongs to the person. An application CV stays attached
to its application; staff can stop sharing it through the profile switch.
No moderation notification is sent.

| Route | Access |
| --- | --- |
| `GET /api/users/:id/public-profile` | `users:read`, shared or hidden |
| `PUT /api/users/:id/public-profile` | `users:write`, idempotency, audited |
| `GET /api/users/:id/public-profile/cv` | `users:read`, shared or unshared |
| `DELETE /api/users/:id/public-profile/cv` | `users:write`, idempotency, audited |

These routes enforce the same synthetic-account boundary as other user edits.
Staff writes use the owner's row lock and refuse pending account removal;
they do not require the target to retain event access. Audit records identify
the staff actor, source `admin` and changed fields without retaining profile
text, links or filenames. Repeating unchanged settings writes and broadcasts
nothing. The staff photo removal route records its own audit entry.
The legacy hide-and-clear route also enforces the synthetic-account boundary.

Project data shows a member's photo under the same rule as the public profile:
a visible profile that shares its photo shows it on projects and in the
gallery too; hiding either hides it there (see [projects](./projects.md)).
The name follows the same rule: without a visible profile the gallery does not
name the member. Every write that changes it, declining the networking step of
onboarding included, invalidates the shared gallery cache.

Public profile is its own tab of My profile (see
[`navigation.md`](./navigation.md)); switching tabs preserves edits. It has its
own Save; the live preview sits below the fields, one grid column wide. Personal dietary fields are
grouped separately in Personal details (Account tab) behind an "I have restrictions"
box; unticking it hides the fields and keeps their values until saved. Email, password and GitHub live in Account and security; roles and
account removal have their own sections.

## Help desk categories (H61)

Public profile previews and scanned-person readers show `helpTopics` for published
helpers. The helper profile is this profile: the bio is edited only here. Publishing a
helper profile does not change networking opt-in, but it is the consent that
shows the person's entry (`helperProfileEntry`, same fields and per-field
switches) in `GET /api/helpdesk/helpers/:userId`, and lets help desk readers
open that helper's shared CV and photo without a scan.

## Staff record

The staff person record keeps notes alongside its editable properties; Attendance is the first view and includes the person's RSVP when they are asked any: meals and activities in time order with what the person answered (will attend, will not attend, not sure, no answer), saved one answer at a time ([`catering-rsvp.md`](./catering-rsvp.md#on-the-person-record)). Meals served are listed under activity passes. Certificates is a view of its own for `presence:manage`. The former Overview link opens Attendance. Properties run name, ID, shirt size and language, then event access and badge when the reader can see the accreditation card, then dietary restrictions, dietary notes and staff notes, with hairlines between those groups. Event access is not a confirmed spot: access can exist without one, so the record never shows a confirmed-spot property. Access groups roles, enterprise memberships and effective capabilities in that order. Staff with `sponsors:manage` can link or unlink enterprise memberships from the record.

The web person record uses the shared wide record layout: profile sections distribute across two columns on large windows while keeping their reading order on narrow screens.
