# HackUDC 2027 onboarding

The current edition is `event_config.event_key`. `PUT /api/event` changes it under
`event:manage`; the first change from the reserved `default` key adopts the
legacy applications and role evidence into the named edition. Later changes
leave old applications, role evidence, RSVP answers, mentor publication and
onboarding decisions under their original key. New application forms record
the current key. The `default` key cannot be reused after adoption.

`GET /api/me/onboarding` resolves the fixed sequence: welcome, profile,
dietary, networking, mentor profile, RSVP, notifications, share and completion.
The read also lists `companies`, the current-edition companies a sponsor
representative comes with (H73), so the journey can name them and hand off to
their company page. The organizer edits step enablement, requirement, applicable attendance kinds,
revision policy, trilingual welcome text, a logo/accent brand pair and a fixed list of profile fields through
`GET/PUT /api/event/onboarding`. It is a single settings save and audit event.
A change to enablement, requirement or applicable kinds increments the revision.
The networking step is always optional; configuration cannot require consent.
`PUT /api/me/onboarding/:step` persists a completed, skipped, deferred or
declined decision with an idempotency key and row lock. Step decisions are the
person's own and are not audited; declining networking withdraws directory
consent, audited as that `public_profile.updated` change. A deferral
is only recorded: the step stays `deferred`, still owed, and each client decides
when to offer it again. Mobile does so once each time the app is opened from
scratch, not on return from the background, and waits for the next opening when
a link, widget, shortcut or notification opened the app. The web does so at the
next sign-in or browser session. Skipped and declined steps never return this
way. `deferUntil` is optional and kept for released app versions, which send
the next morning: once it passes the step reads pending. Existing profile, dietary, notification, directory consent, mentor and RSVP facts
are shown as completed even before a step-state row exists, so migration does not
re-prompt people who already answered. An explicit Complete action can record
that fact as a milestone. Completed steps re-open when their underlying fact
becomes false, and skipped steps re-open on a later configuration revision.
The RSVP step is pending only for an unlocked offered item without an answer;
explicit unsure answers are valid. Offers come from the same `offeredRsvps`
query as the profile editor, including role audiences. Locked unanswered items
never trap onboarding. Welcome, share and completion are persisted milestones.
Completion requires all applicable required steps to be finished. Deferring a
required step postpones it and leaves completion unavailable.

Attendance is derived in `event_attendance_kinds` and read through
`identity/attendance.ts`. Confirmed participant application evidence wins over
mentor, sponsor and staff. Seeded Participant/Mentor role assignments are
recorded in `user_role_event_evidence` for the edition, including repeated
assignment attempts after an edition changes. This table holds role evidence,
not a mutable kind override. Without current-edition evidence, attendance kind
is unknown; meal RSVP offers fail closed for that account. `helpdesk:offer`
(including the `*` wildcard) alone gates the mentor profile step and editing.
Losing that capability hides the profile from publication and onboarding but
retains its row for a later grant.

RSVP settings and answers use `(activity_id,event_key)` and
`(user_id,activity_id,event_key)` respectively. An answer row with `attending`
`NULL` means explicitly unsure; no row means unanswered. Historical meal-plan
answers were copied to the current edition, and settings were created for all
currently offered sponsor meals plus meals with historical answers. A
participant is never offered a meal RSVP, whatever the settings say.

The networking step also discloses (#934, #935) that while the profile is
shared, the person's name and connections appear on the public TV connections
graph; declining to create a profile keeps the person off it. There is no
separate switch. People who already share their profile newly appear on the
public screens, so an announcement to existing users is needed before launch;
it is not built and is tracked separately (see the TV connections graph spec).
Organizer privacy review is required before launch.

Networking completion does not create consent. Only the public-profile editor
can opt a person in. Declining networking clears `directory_visible` and
`consented_at` in the same transaction as the onboarding decision; deferring
does not opt in. Mentor publication is independent of directory consent and
exposes only the intended public mentor fields.

Account removal deletes RSVP answers, onboarding decisions and mentor profiles
(including expertise through cascade) before anonymizing a retained user row.
Final user deletion also cascades these tables.

## Editions

Step decisions are stored per `(user, event_key)` and the config comes from
`event_config`, which holds the current edition's live settings, so a new
edition starts with an empty onboarding config. `readOnboarding` resolves the
edition with `current_edition()`; saving the onboarding settings is a
current-edition write.
