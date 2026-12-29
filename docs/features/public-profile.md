# Public profile (#934, #935)

The opt-in card that an attendee shares with the people who scan their badge: name, photo,
headline, bio, links, CV, projects. This document covers what it holds, who reads it, how
photos and CVs are stored, and how staff moderate it. There is no people directory; people
enter someone's [diary](./diary.md) only by a scan.

Code: `apps/api/src/modules/directory/` (the module and its routes keep that name),
`apps/api/src/modules/account/routes/photo.ts` and `apps/api/src/lib/profile-files.ts`.

## Sharing

- Sharing starts off. It is turned on by the person, in My profile or in the
  [onboarding](../web/onboarding.md), and only by them. `consented_at` records when.
- A profile is visible only while it is shared, the person has event access and the account
  is not a test one.
- Turning it off keeps the text and the switches for later.
- By default the card shows the initial of the surname and no photo, and does show the
  project and the linked GitHub account. The linked Discord account stays hidden until the person shows it.
- Adding a photo from the public profile editor turns on "show my photo" in the same
  transaction (`POST /api/me/photo?showOnProfile=true`). Uploads from anywhere else do not,
  and none of them shares the profile.

### The TV connections graph

Sharing also puts the person on the public
[connections graph](./tv-screens.md#connections-graph) of the event's screens: a dot
joined to the people and companies they met, with their name when they are among the most
connected of their group. It is the only exception to "only the people who scan you", and has
no switch of its own.

- People who do not share do not appear at all, not even as an anonymous dot.
- Turning sharing off, by the person or by staff, removes them and their lines on the next
  refresh. It cannot take back photos of the screen.
- Before the opt-in, the text must say that the person appears on public screens, that their
  name may show, that screens can be photographed and that turning it off removes them. It must
  not promise that a name stays hidden, because that depends on the connections. The Privacy
  Policy, section 3.4, says the same.

## What a reader sees

| Reader | Sees |
|---|---|
| Someone who saved the person by scanning them | The whole card |
| Any attendee, if the person speaks at a visible activity open to participants or represents a visible company (H44, H48) | The card without the CV |
| Help desk readers, if the person published a helper profile (H61, H63) | The card and the shared CV, without a scan and even if sharing is off |
| Anyone else, `*` included | 404, the same as for a person who does not exist, so nobody can find out who hides |

If the person does not share but published a support profile, someone who saved them sees only
their name with the initial and their expertise.

`DirectoryEntry` in `directory/service.ts` is the complete list of fields. **Nothing else
leaves the module**: no email, DNI, badge, diet, university, size, application state,
capabilities, presence, teammates or storage keys. Notes on some fields:

- The role is the highest visible one, the same as on the badge.
- GitHub and Discord are the linked accounts, never typed text. Hiding one does not unlink it.
- Discord shows the username and opens `https://discord.com/users/<id>`, the person's profile in Discord itself. Its
  apps for iOS and Android claim that address, so there it opens the app; on a computer it opens Discord in the browser.
  `show_discord` starts off, and goes off again when the account is unlinked or replaced: people also link it for a
  [role](./campaigns/discord.md#roles-for-sponsors-and-organizers-h43), and that never publishes it.
- Challenges leave out canceled and disqualified queue entries, and what is not published.
- Activities and companies are always shown, because they are public already.
- `project` is only for older app versions; use `projects`.

Projects and the gallery follow the same rule: a member without a visible profile is not named
there, and their photo needs "show my photo" ([projects](./projects.md)).

## Fields

`user_public_profiles` has one row per user. Name and photo stay in `users` and are never
copied.

| Field | Rule |
|---|---|
| Headline, location note, bio | 80, 60 and 500 characters. Only the bio keeps line breaks |
| Links | Up to 6 different ones, always `https`. A bare host gets it added; addresses with credentials are rejected |
| `share_cv` | Needs a CV. Removing it turns this off |
| `onboarding_completed_at` | That the person finished the profile step, whether or not they share |

Presence is never exposed. The location note is what the person writes ("Table 12").

## Photo and CV

Both are private files under `profiles/<user id>/`, up to 5 MB. The API checks the type from
the content (PNG, JPEG, WebP, PDF) and ignores the declared one. Web and mobile shrink a larger
photo before uploading it.

- The file name comes from the `Idempotency-Key`, so a retry writes the same object. It is
  written under the lock of the user's row, the same one account removal takes, and the old
  file is deleted after the commit.
- Every photo is served by `/api/users/:id/photo`. It can be read by the person, `users:read`,
  the scanner roles (any photo, to check faces), and whoever may see the card if the photo is
  shown. Lists return `null` for a photo the reader could not open, and the route answers the
  same 404 in every case, so neither reveals that a private photo exists.
- Photos are cached for 5 minutes in the reader's browser, so a hidden one can take that long
  to disappear. CVs are never cached.

### CV from the application

The profile uses the CV of the person's application, if they submitted one:

1. The file question marked "Use as profile CV" in the form builder (H11).
2. Otherwise, a file question whose key or label contains the word CV, curriculum or resume.
   No other file is ever taken.

It must be a PDF and the latest submitted one wins. While it exists it replaces the CV
uploaded in the profile and cannot be changed there (409). **Sharing it is still the person's
choice**: the consent to share it with sponsors (H56) does not count here.

## Default avatars (#934, H55)

People without a photo get one of 31 mascot drawings on one of six colors.
`mascotAvatarChoice(userId)` (`@hackos/shared/mascot-avatars`) picks both from the user id, so
they are the same on every screen and nothing is stored. Use the user id, never the name, when
it is known. A photo that is loading or fails shows the same drawing.

The PNGs are in `packages/shared/assets/avatars/`, without background: the interface adds the
color and the circle. Rebuild them from `assets/mascots/` with
`python3 scripts/generate-mascot-avatars.py` (needs Pillow). It only crops, scales, mirrors and
turns the original art.

## Support profile

Whoever holds `helpdesk:offer` can publish a support profile for the edition
(`GET`/`PUT /api/me/mentor-profile`, and `/api/users/:id/mentor-profile` for staff). It is only a
switch: the expertise is their [help desk](./help-desk.md) categories, and the bio and photo are
the public profile's.

- Without the capability, publishing answers 403 `mentor_profile_not_eligible`. The stored
  choice is hidden and comes back with the capability.
- Publishing it does not share the public profile.

## Moderation (H8, H53)

The Public profile tab of `/users/:id` shows it to `users:read` even if it is not shared, with
its CV. With `users:write` staff can edit the text, turn switches off, remove the photo or an
uploaded CV, and stop sharing.

- **Staff can never turn a switch on** (409 `profile_consent_required`). That consent belongs to
  the person.
- A CV from an application cannot be removed here; staff can stop sharing it.
- `DELETE /api/users/:id/public-profile` hides the profile, clears its texts and links and stops
  sharing the CV. The person may share again.
- The person is not notified.

## Writes, audit and refresh

- Writes lock the user's row, need an `Idempotency-Key` and reject accounts being removed (409).
  Saving the same values writes nothing.
- A person's own edits are audited only when they change consent (`directoryVisible`,
  `shareCv`) or remove a CV they were sharing. Everything staff do is audited. The audit rows
  name the changed fields and never hold text, links or file names.
- Changes that affect a card send `domain.changed` on the `directory` topic, without data.
  Role and queue changes do not: open pages pick them up when they get focus.
- The editor does not listen to that topic, because it fires with anyone's changes and every open
  profile would reload.
- [Account removal](./account-deletion-data.md) deletes the row and the whole
  `profiles/<user id>/` folder. The personal export includes the profile (H54).
